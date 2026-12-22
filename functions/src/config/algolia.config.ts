import { registerAs } from '@nestjs/config';
import { getValidatedEnv } from './env.validation.js';

export const algoliaConfig = registerAs('algolia', () => {
  const env = getValidatedEnv();
  return {
    appId: env.ALGOLIA_APP_ID,
    adminApiKey: env.ALGOLIA_ADMIN_API_KEY,
    indexName: env.ALGOLIA_INDEX_NAME,
  };
});
