import { resetValidatedEnvCache, validateEnv } from './env.validation.js';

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
});
