import { z } from 'zod';

const EMULATOR_HOST_KEYS = [
  'FIREBASE_AUTH_EMULATOR_HOST',
  'FIRESTORE_EMULATOR_HOST',
  'FIREBASE_STORAGE_EMULATOR_HOST',
  'FIREBASE_DATABASE_EMULATOR_HOST',
] as const;

interface ParsedFirebaseConfig {
  projectId?: string;
  storageBucket?: string;
  databaseURL?: string;
}

function parseFirebaseConfig(raw?: string): ParsedFirebaseConfig {
  if (!raw?.trim()) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    return {
      projectId:
        typeof record.projectId === 'string' && record.projectId.trim()
          ? record.projectId.trim()
          : undefined,
      storageBucket:
        typeof record.storageBucket === 'string' && record.storageBucket.trim()
          ? record.storageBucket.trim()
          : undefined,
      databaseURL:
        typeof record.databaseURL === 'string' && record.databaseURL.trim()
          ? record.databaseURL.trim()
          : undefined,
    };
  } catch {
    return {};
  }
}

export function isProductionRuntime(
  env: Record<string, unknown> = process.env,
): boolean {
  if (typeof env.NODE_ENV === 'string' && env.NODE_ENV.length > 0) {
    return env.NODE_ENV === 'production';
  }
  return (
    Boolean(env.K_SERVICE || env.FUNCTION_TARGET) &&
    env.FUNCTIONS_EMULATOR !== 'true'
  );
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).optional(),
    K_SERVICE: z.string().optional(),
    FUNCTION_TARGET: z.string().optional(),
    FUNCTIONS_EMULATOR: z.string().optional(),
    FIREBASE_CONFIG: z.string().optional(),
    FIREBASE_AUTH_EMULATOR_HOST: z.string().optional(),
    FIRESTORE_EMULATOR_HOST: z.string().optional(),
    FIREBASE_STORAGE_EMULATOR_HOST: z.string().optional(),
    FIREBASE_DATABASE_EMULATOR_HOST: z.string().optional(),
    PORT: z.preprocess(val => {
      if (typeof val === 'number' && Number.isInteger(val) && val > 0) {
        return val;
      }
      if (typeof val === 'string' && /^\d+$/.test(val.trim())) {
        const parsed = Number(val.trim());
        return parsed > 0 ? parsed : undefined;
      }
      return undefined;
    }, z.number().int().positive().default(3000)),
    CORS_ORIGINS: z
      .string()
      .default(
        'http://127.0.0.1:5000,http://localhost:5000,http://127.0.0.1:5173,http://localhost:5173',
      ),
    FIREBASE_PROJECT_ID: z.string().optional(),
    GCLOUD_PROJECT: z.string().optional(),
    FIREBASE_STORAGE_BUCKET: z.string().optional(),
    FIREBASE_DATABASE_URL: z.string().optional(),
    ALGOLIA_APP_ID: z.string().optional(),
    ALGOLIA_ADMIN_API_KEY: z.string().optional(),
    ALGOLIA_INDEX_NAME: z.string().optional(),
  })
  .transform(data => {
    const nodeEnv =
      data.NODE_ENV ??
      (isProductionRuntime(data) ? 'production' : 'development');
    const fbConfig = parseFirebaseConfig(data.FIREBASE_CONFIG);
    const projectId =
      data.FIREBASE_PROJECT_ID ??
      data.GCLOUD_PROJECT ??
      fbConfig.projectId ??
      'demo-twitter-app';

    return {
      ...data,
      NODE_ENV: nodeEnv,
      FIREBASE_PROJECT_ID: projectId,
      FIREBASE_STORAGE_BUCKET:
        data.FIREBASE_STORAGE_BUCKET ?? fbConfig.storageBucket,
      FIREBASE_DATABASE_URL:
        data.FIREBASE_DATABASE_URL ??
        // emulators:exec supplies a legacy namespace. Match the client and deployed emulator rules.
        (data.FIREBASE_DATABASE_EMULATOR_HOST
          ? `https://${projectId}-default-rtdb.firebaseio.com`
          : fbConfig.databaseURL),
      ALGOLIA_APP_ID: data.ALGOLIA_APP_ID?.trim() || undefined,
      ALGOLIA_ADMIN_API_KEY: data.ALGOLIA_ADMIN_API_KEY?.trim() || undefined,
      ALGOLIA_INDEX_NAME: data.ALGOLIA_INDEX_NAME?.trim() || 'chirp_posts',
    };
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') {
      return;
    }

    if (
      !data.FIREBASE_PROJECT_ID ||
      data.FIREBASE_PROJECT_ID.startsWith('demo-')
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['FIREBASE_PROJECT_ID'],
        message:
          'FIREBASE_PROJECT_ID must be a real (non-demo) project ID in production',
      });
    }

    for (const key of EMULATOR_HOST_KEYS) {
      if (data[key]?.trim()) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: `${key} must not be set in production`,
        });
      }
    }

    const origins = data.CORS_ORIGINS.split(',')
      .map(origin => origin.trim())
      .filter(Boolean);

    if (origins.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message: 'CORS_ORIGINS must specify at least one https:// origin',
      });
      return;
    }

    for (const origin of origins) {
      let valid = false;
      try {
        const parsed = new URL(origin);
        valid = parsed.protocol === 'https:' && parsed.origin === origin;
      } catch {
        valid = false;
      }
      if (!valid) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: `CORS_ORIGINS entry "${origin}" must be a valid https:// origin without path or trailing slash in production`,
        });
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

let cachedEnv: EnvConfig | undefined;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map(issue => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Environment validation failed: ${formatted}`);
  }
  cachedEnv = parsed.data;
  return parsed.data;
}

export function getValidatedEnv(): EnvConfig {
  return cachedEnv ?? validateEnv(process.env);
}

export function resetValidatedEnvCache(): void {
  cachedEnv = undefined;
}
