import { registerAs } from '@nestjs/config';
import { getValidatedEnv } from './env.validation.js';

export const firebaseConfig = registerAs('firebase', () => {
  const env = getValidatedEnv();
  return {
    projectId: env.FIREBASE_PROJECT_ID,
    storageBucket:
      env.FIREBASE_STORAGE_BUCKET ?? `${env.FIREBASE_PROJECT_ID}.appspot.com`,
    databaseURL: env.FIREBASE_DATABASE_URL,
  };
});
