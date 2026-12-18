import { registerAs } from '@nestjs/config';
import { getValidatedEnv } from './env.validation.js';

export const appConfig = registerAs('app', () => {
  const env = getValidatedEnv();
  return {
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    corsOrigins: env.CORS_ORIGINS.split(',')
      .map(origin => origin.trim())
      .filter(Boolean),
  };
});
