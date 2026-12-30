import {
  FieldPath,
  type Firestore,
  type DocumentSnapshot,
} from 'firebase-admin/firestore';
import { buildSearchTokens } from '../posts/utils/search-tokens.util.js';

export async function backfillTokens(
  db: Firestore,
  apply: boolean,
  after?: string,
  report?: (progress: object) => void,
) {
  const counts = {
    scanned: 0,
    changed: 0,
    skipped: 0,
    failed: 0,
    conflicted: 0,
  };
  const base = db
    .collection('posts')
    .orderBy(FieldPath.documentId())
    .limit(100);
  let cursor = after;
  async function update(snapshot: DocumentSnapshot) {
    for (let attempt = 0; ; attempt++) {
      const data = snapshot.data();
      if (!data) return false;
      if (typeof data.title !== 'string' || typeof data.text !== 'string')
        throw new Error('Invalid post');
      const searchTokens = buildSearchTokens(data.title, data.text);
      if (JSON.stringify(data.searchTokens) === JSON.stringify(searchTokens))
        return false;
      if (!apply) return true;
      try {
        await snapshot.ref.update(
          { searchTokens },
          { lastUpdateTime: snapshot.updateTime! },
        );
        return true;
      } catch (error) {
        if (
          !(
            error instanceof Error &&
            'code' in error &&
            (error.code === 9 || error.code === 5)
          ) ||
          attempt >= 2
        )
          throw error;
        if (attempt === 0) counts.conflicted++;
        snapshot = await snapshot.ref.get();
      }
    }
  }
  for (;;) {
    const page = await (cursor ? base.startAfter(cursor) : base).get();
    for (const doc of page.docs) {
      counts.scanned++;
      try {
        if (await update(doc)) counts.changed++;
        else counts.skipped++;
        cursor = doc.id;
      } catch (error) {
        counts.failed++;
        report?.({ ...counts, after: cursor });
        throw error;
      }
    }
    report?.({ ...counts, after: cursor });
    if (page.size < 100) return counts;
  }
}
