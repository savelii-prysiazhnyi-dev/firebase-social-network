import { registerAs } from '@nestjs/config';
import { getValidatedEnv } from './env.validation.js';

// Resolve the secret only when Nest constructs the runtime context. The
// scheduler shares AppModule but only dispatches jobs and has no binding.
export function runtimeSearchConfig(
  appId: string | undefined,
  indexName: string,
  target: string | undefined,
) {
  if (!appId || target === 'recoverAccountDeletions')
    return { appId: undefined, indexName, apiKey: undefined };
  const apiKey = process.env.ALGOLIA_API_KEY?.trim();
  if (!apiKey)
    throw new Error('Algolia is enabled but the runtime secret is missing');
  return { appId, indexName, apiKey };
}
export const algoliaConfig = registerAs('algolia', () => {
  const env = getValidatedEnv();
  return runtimeSearchConfig(
    env.ALGOLIA_APP_ID,
    env.ALGOLIA_INDEX_NAME,
    env.FUNCTION_TARGET,
  );
});
