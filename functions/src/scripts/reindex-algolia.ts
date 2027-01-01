import { configureSearch } from './configure-search.js';
import { algoliasearch } from 'algoliasearch';
import { getApps, initializeApp } from 'firebase-admin/app';
import { FieldPath, getFirestore, Timestamp } from 'firebase-admin/firestore';

async function main(log: (message: string) => void): Promise<void> {
  log('Starting Algolia reindex');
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

  await configureSearch(algolia, indexName, log);

  let lastId: string | null = null;
  let totalIndexed = 0;
  const batchSize = 200;

  for (let batch = 1; ; batch++) {
    let query = db
      .collection('posts')
      .orderBy(FieldPath.documentId())
      .limit(batchSize);

    if (lastId) {
      query = query.startAfter(lastId);
    }

    log(`Reading Firestore batch ${batch}`);
    const snap = await query.get();
    log(`Read ${snap.size} posts in batch ${batch}`);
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

    log(`Uploading batch ${batch} to ${indexName} and waiting for indexing`);
    await algolia.saveObjects({ indexName, objects, waitForTasks: true });
    totalIndexed += objects.length;
    log(`Indexed batch ${batch} (${totalIndexed} posts total)`);
    lastId = snap.docs[snap.docs.length - 1].id;

    if (snap.docs.length < batchSize) {
      break;
    }
  }

  log(`Indexed ${totalIndexed} post(s) into Algolia index "${indexName}".`);
}

const started = performance.now();
let stage = '';
function log(message: string) {
  stage = message;
  console.log(
    `[${((performance.now() - started) / 1000).toFixed(1)}s] ${message}`,
  );
}

const heartbeat = setInterval(() => {
  console.log(
    `[${Math.floor((performance.now() - started) / 1000)}s] Still running — ${stage}`,
  );
}, 30_000);
heartbeat.unref();

main(log)
  .finally(() => clearInterval(heartbeat))
  .catch((err: unknown) => {
    console.error('Algolia reindex failed:', err);
    process.exit(1);
  });
