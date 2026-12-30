import { afterEach, expect, it, vi } from 'vitest';
import { runtimeSearchConfig } from './algolia.config.js';
afterEach(() => vi.unstubAllEnvs());
it('allows disabled installations and recovery without accessing a secret', () => {
  vi.stubEnv('ALGOLIA_API_KEY', undefined);
  expect(runtimeSearchConfig(undefined, 'posts', 'api').apiKey).toBeUndefined();
  expect(
    runtimeSearchConfig('app', 'posts', 'recoverAccountDeletions').appId,
  ).toBeUndefined();
});
it.each(['api', 'processAccountDeletion', undefined])(
  'requires a restricted key for enabled runtime %s',
  target => {
    vi.stubEnv('ALGOLIA_API_KEY', '  ');
    expect(() => runtimeSearchConfig('app', 'posts', target)).toThrow(
      'runtime secret is missing',
    );
    vi.stubEnv('ALGOLIA_API_KEY', 'test-key');
    expect(runtimeSearchConfig('app', 'posts', target)).toEqual({
      appId: 'app',
      indexName: 'posts',
      apiKey: 'test-key',
    });
  },
);
