import type { Algoliasearch } from 'algoliasearch';
import { searchIndices } from '../search/search-index.js';

type SettingsClient = Pick<
  Algoliasearch,
  'getSettings' | 'indexExists' | 'setSettings' | 'waitForTask'
>;

export async function configureSearch(client: SettingsClient, primary: string) {
  const names = searchIndices(primary);
  const current = (await client.indexExists({ indexName: primary }))
    ? await client.getSettings({ indexName: primary })
    : undefined;
  if (current?.primary) throw new Error('Configured posts index is a replica');
  const replicas = new Set(current?.replicas);
  for (const indexName of [names.hot, names.latest]) {
    if (replicas.has(indexName)) continue;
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
    const { taskID } = await client.setSettings({
      indexName,
      indexSettings: {
        ...shared,
        ranking,
        customRanking,
        ...(attached && { replicas: attached }),
      },
    });
    await client.waitForTask({ indexName, taskID });
  }

  const score = 'desc(hotScore)';
  const date = 'desc(createdAtMs)';
  await apply(primary, relevance, [score, date], [...replicas]);
  await apply(names.hot, [score, ...relevance], [date]);
  await apply(names.latest, [date, ...relevance], [score]);
}
