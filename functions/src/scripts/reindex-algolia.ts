import { algoliasearch } from 'algoliasearch';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';

async function main(): Promise<void> {
  const appId = process.env.ALGOLIA_APP_ID?.trim();
  const adminApiKey = process.env.ALGOLIA_ADMIN_API_KEY?.trim();
  const indexName = process.env.ALGOLIA_INDEX_NAME?.trim() || 'chirp_posts';

  if (!appId || !adminApiKey) {
    throw new Error(
      'ALGOLIA_APP_ID and ALGOLIA_ADMIN_API_KEY must be set to reindex posts.',
    );
  }

  const projectId =
    process.env.FIREBASE_PROJECT_ID ??
    process.env.GCLOUD_PROJECT ??
    'demo-twitter-app';

  const app =
    getApps().length > 0 ? getApps()[0] : initializeApp({ projectId });
  const db = getFirestore(app);
  const algolia = algoliasearch(appId, adminApiKey);

  await algolia.setSettings({
    indexName,
    indexSettings: {
      searchableAttributes: ['title', 'text'],
      attributesForFaceting: ['filterOnly(authorId)'],
      customRanking: ['desc(hotScore)', 'desc(createdAtMs)'],
    },
  });

  let lastId: string | null = null;
  let totalIndexed = 0;
  const batchSize = 200;

  while (true) {
    let query = db
      .collection('posts')
      .orderBy(FieldPath.documentId())
      .limit(batchSize);

    if (lastId) {
      query = query.startAfter(lastId);
    }

    const snap = await query.get();
    if (snap.empty) {
      break;
    }

    const objects = snap.docs.map(doc => {
      const data = doc.data();
      const createdAtMs =
        data.createdAt instanceof Timestamp
          ? data.createdAt.toMillis()
          : Date.now();
      return {
        objectID: doc.id,
        authorId: typeof data.authorId === 'string' ? data.authorId : '',
        title: typeof data.title === 'string' ? data.title : '',
        text: typeof data.text === 'string' ? data.text : '',
        hotScore: typeof data.hotScore === 'number' ? data.hotScore : 0,
        createdAtMs,
      };
    });

    await algolia.saveObjects({ indexName, objects });
    totalIndexed += objects.length;
    lastId = snap.docs[snap.docs.length - 1].id;

    if (snap.docs.length < batchSize) {
      break;
    }
  }

  console.log(
    `Indexed ${totalIndexed} post(s) into Algolia index "${indexName}".`,
  );
}

main().catch((err: unknown) => {
  console.error('Algolia reindex failed:', err);
  process.exit(1);
});
