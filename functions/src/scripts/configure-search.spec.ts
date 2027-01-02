import { describe, expect, it, vi } from 'vitest';
import { configureSearch } from './configure-search.js';

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }));

function mockClient(replicas: string[]) {
  return {
    indexExists: vi.fn(({ indexName }: { indexName: string }) =>
      Promise.resolve(indexName === 'posts'),
    ),
    getSettings: vi.fn().mockResolvedValue({ replicas }),
    setSettings: vi.fn().mockResolvedValue({ taskID: 42 }),
    getTask: vi.fn().mockResolvedValue({ status: 'published' }),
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
        expect(client.getTask).toHaveBeenNthCalledWith(i + 1, {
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
  it('reports pending responses and waits for publication before configuring replicas', async () => {
    const client = mockClient([]);
    client.getTask.mockResolvedValueOnce({ status: 'notPublished' });
    const log = vi.fn();
    await configureSearch(client, 'posts', log);
    expect(log).toHaveBeenCalledWith(
      'posts settings task 42 poll 1/100 returned notPublished',
    );
    expect(log).toHaveBeenCalledWith(
      'posts settings task 42 poll 2/100 returned published',
    );
    expect(client.getTask).toHaveBeenNthCalledWith(2, {
      indexName: 'posts',
      taskID: 42,
    });
  });

  it('stops after 100 pending responses without configuring replicas', async () => {
    const client = mockClient([]);
    client.getTask.mockResolvedValue({ status: 'notPublished' });
    await expect(configureSearch(client, 'posts', vi.fn())).rejects.toThrow(
      'posts settings task 42 poll 100/100 returned notPublished',
    );
    expect(client.getTask).toHaveBeenCalledTimes(100);
    expect(client.setSettings).toHaveBeenCalledTimes(1);
  });

  it('propagates a rejected poll without submitting replica settings', async () => {
    const client = mockClient([]);
    client.getTask.mockRejectedValueOnce(new Error('Forbidden'));
    await expect(configureSearch(client, 'posts', vi.fn())).rejects.toThrow(
      'Forbidden',
    );
    expect(client.getTask).toHaveBeenCalledTimes(1);
    expect(client.setSettings).toHaveBeenCalledTimes(1);
  });

  it('stops before changing settings when a target is already in use', async () => {
    const client = mockClient([]);
    client.indexExists.mockResolvedValue(true);
    await expect(configureSearch(client, 'posts', vi.fn())).rejects.toThrow(
      'posts_trending',
    );
    expect(client.setSettings).not.toHaveBeenCalled();
  });
});
