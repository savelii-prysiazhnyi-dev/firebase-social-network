import { describe, expect, it, vi } from 'vitest';
import { configureSearch } from './configure-search.js';

function mockClient(replicas: string[]) {
  return {
    indexExists: vi.fn(({ indexName }: { indexName: string }) =>
      Promise.resolve(indexName === 'posts'),
    ),
    getSettings: vi.fn().mockResolvedValue({ replicas }),
    setSettings: vi.fn().mockResolvedValue({ taskID: 42 }),
    waitForTask: vi.fn(),
  };
}

describe('configureSearch', () => {
  it.each(
    [[], ['posts_trending', 'posts_latest']].map(existing => ({ existing })),
  )(
    'preserves unrelated declarations and configures standard replicas with $existing',
    async ({ existing }) => {
      const client = mockClient(['virtual(other)', ...existing]);
      const log = vi.fn();
      await configureSearch(client, 'posts', log);
      const names = ['posts', 'posts_trending', 'posts_latest'];
      for (const [i, indexName] of names.entries()) {
        expect(log).toHaveBeenCalledWith(
          `Waiting for ${indexName} settings task 42`,
        );
        expect(log).toHaveBeenCalledWith(
          `Published ${indexName} settings task 42`,
        );
        expect(client.waitForTask).toHaveBeenNthCalledWith(i + 1, {
          indexName,
          taskID: 42,
        });
        expect(client.setSettings).toHaveBeenNthCalledWith(i + 1, {
          indexName,
          indexSettings: expect.objectContaining({
            ...(i === 0 && { replicas: ['virtual(other)', ...names.slice(1)] }),
            ranking: expect.arrayContaining(['typo', 'exact']) as unknown,
            searchableAttributes: ['title', 'text'],
            attributesForFaceting: ['filterOnly(authorId)'],
          }) as unknown,
        });
      }
      const requests = client.setSettings.mock.calls.map(
        ([request]) => request as { indexSettings: { ranking: string[] } },
      );
      expect(requests.map(r => r.indexSettings.ranking[0])).toEqual([
        'typo',
        'desc(hotScore)',
        'desc(createdAtMs)',
      ]);
    },
  );
  it('stops before changing settings when a target is already in use', async () => {
    const client = mockClient([]);
    client.indexExists.mockResolvedValue(true);
    await expect(configureSearch(client, 'posts', vi.fn())).rejects.toThrow(
      'posts_trending',
    );
    expect(client.setSettings).not.toHaveBeenCalled();
  });
});
