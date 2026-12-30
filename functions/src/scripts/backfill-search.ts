import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { parseArgs } from 'node:util';
import { backfillTokens } from './search-token-pages.js';

async function main() {
  const {
    values: { project, after, apply },
  } = parseArgs({
    options: {
      project: { type: 'string' },
      after: { type: 'string' },
      apply: { type: 'boolean', default: false },
    },
  });
  if (
    !project ||
    !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    after?.includes('/')
  )
    throw new Error(
      'Specify --project PROJECT_ID and optionally --after DOCUMENT_ID and --apply',
    );
  if (project.startsWith('demo-') && !process.env.FIRESTORE_EMULATOR_HOST)
    throw new Error('Demo project requires Firestore emulator');
  const db = getFirestore(initializeApp({ projectId: project }));
  console.log({
    project,
    apply,
    emulator: Boolean(process.env.FIRESTORE_EMULATOR_HOST),
  });
  try {
    await backfillTokens(db, apply, after, progress =>
      console.log(JSON.stringify(progress)),
    );
  } finally {
    await db.terminate();
  }
}
main().catch(() => {
  console.error(
    'Backfill stopped. Resume from the last successful checkpoint.',
  );
  process.exitCode = 1;
});
