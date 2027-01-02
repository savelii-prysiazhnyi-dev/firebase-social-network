import { setTimeout as delay } from 'node:timers/promises';
import type { Algoliasearch } from 'algoliasearch';
import { searchIndices } from '../search/search-index.js';

type SettingsClient = Pick<
  Algoliasearch,
  'getSettings' | 'indexExists' | 'setSettings' | 'getTask'
>;

export async function configureSearch(
  client: SettingsClient,
  primary: string,
  log: (message: string) => void,
) {
  const names = searchIndices(primary);
  log(`Checking primary index ${primary}`);
  const exists = await client.indexExists({ indexName: primary });
  if (exists) log(`Reading settings for ${primary}`);
  const current = exists
    ? await client.getSettings({ indexName: primary })
    : undefined;
  if (current?.primary) throw new Error('Configured posts index is a replica');
  const replicas = new Set(current?.replicas);
  for (const indexName of [names.hot, names.latest]) {
    if (replicas.has(indexName)) continue;
    log(`Checking replica name ${indexName}`);
    if (
      replicas.has('virtual(' + indexName + ')') ||
      (await client.indexExists({ indexName }))
    ) {
      throw new Error('Refusing to overwrite existing index ' + indexName);
    }
    replicas.add(indexName);
  }

  const shared = {
    searchableAttributes: ['title', 'text'],
    attributesForFaceting: ['filterOnly(authorId)'],
  };
  const relevance = [
    'typo',
    'geo',
    'words',
    'filters',
    'proximity',
    'attribute',
    'exact',
    'custom',
  ];
  async function apply(
    indexName: string,
    ranking: string[],
    customRanking: string[],
    attached?: string[],
  ) {
    log(`Submitting settings for ${indexName}`);
    const { taskID } = await client.setSettings({
      indexName,
      indexSettings: {
        ...shared,
        ranking,
        customRanking,
        ...(attached && { replicas: attached }),
      },
    });
    log(`Waiting for ${indexName} settings task ${taskID}`);
    // Match algoliasearch 5.68's waitForTask retry budget and backoff.
    const maxPolls = 100;
    for (let poll = 1; ; poll++) {
      const { status } = await client.getTask({ indexName, taskID });
      const detail = `${indexName} settings task ${taskID} poll ${poll}/${maxPolls} returned ${status}`;
      log(detail);
      if (status === 'published') break;
      if (poll === maxPolls) {
        throw new Error(
          `Stopped waiting after ${detail}. Check the task before retrying.`,
        );
      }
      await delay(Math.min(poll * 200, 5000));
    }
    log(`Published ${indexName} settings task ${taskID}`);
  }

  const score = 'desc(hotScore)';
  const date = 'desc(createdAtMs)';
  await apply(primary, relevance, [score, date], [...replicas]);
  await apply(names.hot, [score, ...relevance], [date]);
  await apply(names.latest, [date, ...relevance], [score]);
}
