import {
  isProductionRuntime,
  resetValidatedEnvCache,
  validateEnv,
} from './env.validation.js';

describe('validateEnv', () => {
  beforeEach(() => {
    resetValidatedEnvCache();
  });

  it('applies development defaults when minimal env is given', () => {
    const env = validateEnv({});
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.FIREBASE_PROJECT_ID).toBe('demo-twitter-app');
  });

  it('falls back to default PORT when Functions emulator sets a non-numeric PORT', () => {
    expect(validateEnv({ PORT: '' }).PORT).toBe(3000);
    resetValidatedEnvCache();
    expect(validateEnv({ PORT: '/tmp/functions.sock' }).PORT).toBe(3000);
  });

  it('uses GCLOUD_PROJECT when FIREBASE_PROJECT_ID is omitted', () => {
    const env = validateEnv({ GCLOUD_PROJECT: 'my-prod-project' });
    expect(env.FIREBASE_PROJECT_ID).toBe('my-prod-project');
  });

  it('rejects non-HTTPS or malformed CORS_ORIGINS in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'my-prod-project',
        CORS_ORIGINS: 'http://insecure.example.com',
      }),
    ).toThrow(/https:\/\//);

    resetValidatedEnvCache();
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'my-prod-project',
        CORS_ORIGINS: 'https://app.example.com/',
      }),
    ).toThrow(/https:\/\//);

    resetValidatedEnvCache();
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'my-prod-project',
        CORS_ORIGINS: '',
      }),
    ).toThrow(/CORS_ORIGINS/);
  });

  it('rejects demo project IDs and emulator hosts in production', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'demo-twitter-app',
        CORS_ORIGINS: 'https://app.example.com',
      }),
    ).toThrow(/non-demo/);

    resetValidatedEnvCache();
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'my-prod-project',
        CORS_ORIGINS: 'https://app.example.com',
        FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      }),
    ).toThrow(/FIRESTORE_EMULATOR_HOST/);
  });

  it('infers production when K_SERVICE is set without FUNCTIONS_EMULATOR', () => {
    const env = validateEnv({
      K_SERVICE: 'api',
      FIREBASE_PROJECT_ID: 'my-prod-project',
      CORS_ORIGINS: 'https://app.example.com',
    });
    expect(env.NODE_ENV).toBe('production');
  });

  it('accepts HTTPS CORS_ORIGINS and real project ID in production', () => {
    const env = validateEnv({
      NODE_ENV: 'production',
      FIREBASE_PROJECT_ID: 'my-prod-project',
      CORS_ORIGINS: 'https://app.example.com',
    });
    expect(env.NODE_ENV).toBe('production');
  });

  it('extracts projectId and firebasestorage.app bucket from FIREBASE_CONFIG', () => {
    const env = validateEnv({
      K_SERVICE: 'api',
      CORS_ORIGINS: 'https://fir-twitter-clone-b9201.web.app',
      FIREBASE_CONFIG: JSON.stringify({
        projectId: 'fir-twitter-clone-b9201',
        storageBucket: 'fir-twitter-clone-b9201.firebasestorage.app',
      }),
    });
    expect(env.NODE_ENV).toBe('production');
    expect(env.FIREBASE_PROJECT_ID).toBe('fir-twitter-clone-b9201');
    expect(env.FIREBASE_STORAGE_BUCKET).toBe(
      'fir-twitter-clone-b9201.firebasestorage.app',
    );
  });

  it('prefers explicit FIREBASE_PROJECT_ID and FIREBASE_STORAGE_BUCKET over FIREBASE_CONFIG', () => {
    const env = validateEnv({
      FIREBASE_PROJECT_ID: 'explicit-project',
      FIREBASE_STORAGE_BUCKET: 'explicit-bucket.firebasestorage.app',
      FIREBASE_CONFIG: JSON.stringify({
        projectId: 'fallback-project',
        storageBucket: 'fallback-bucket.firebasestorage.app',
      }),
    });
    expect(env.FIREBASE_PROJECT_ID).toBe('explicit-project');
    expect(env.FIREBASE_STORAGE_BUCKET).toBe(
      'explicit-bucket.firebasestorage.app',
    );
  });

  it('ignores malformed FIREBASE_CONFIG JSON without throwing', () => {
    const env = validateEnv({
      FIREBASE_CONFIG: '{not-valid-json',
    });
    expect(env.FIREBASE_PROJECT_ID).toBe('demo-twitter-app');
    expect(env.FIREBASE_STORAGE_BUCKET).toBeUndefined();
    expect(env.FIREBASE_DATABASE_URL).toBeUndefined();
  });

  it('derives FIREBASE_DATABASE_URL from FIREBASE_CONFIG or emulator host and rejects RTDB emulator in prod', () => {
    const prodEnv = validateEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://fir-twitter-clone-b9201.web.app',
      FIREBASE_CONFIG: JSON.stringify({
        projectId: 'fir-twitter-clone-b9201',
        databaseURL:
          'https://fir-twitter-clone-b9201-default-rtdb.europe-west1.firebasedatabase.app',
      }),
    });
    expect(prodEnv.FIREBASE_DATABASE_URL).toBe(
      'https://fir-twitter-clone-b9201-default-rtdb.europe-west1.firebasedatabase.app',
    );

    resetValidatedEnvCache();
    const emuEnv = validateEnv({
      FIREBASE_CONFIG: JSON.stringify({
        databaseURL: 'https://demo-twitter-app.firebaseio.com',
      }),
      FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
    });
    expect(emuEnv.FIREBASE_DATABASE_URL).toBe(
      'https://demo-twitter-app-default-rtdb.firebaseio.com',
    );

    resetValidatedEnvCache();
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        FIREBASE_PROJECT_ID: 'my-prod-project',
        CORS_ORIGINS: 'https://app.example.com',
        FIREBASE_DATABASE_EMULATOR_HOST: '127.0.0.1:9000',
      }),
    ).toThrow(/FIREBASE_DATABASE_EMULATOR_HOST/);
  });
});

describe('isProductionRuntime', () => {
  it('returns true when K_SERVICE is set without FUNCTIONS_EMULATOR', () => {
    expect(isProductionRuntime({ K_SERVICE: 'api' })).toBe(true);
    expect(
      isProductionRuntime({ K_SERVICE: 'api', FUNCTIONS_EMULATOR: 'true' }),
    ).toBe(false);
  });

  it('respects explicit NODE_ENV over Cloud Functions hints', () => {
    expect(
      isProductionRuntime({ NODE_ENV: 'development', K_SERVICE: 'api' }),
    ).toBe(false);
    expect(isProductionRuntime({ NODE_ENV: 'production' })).toBe(true);
  });
});
