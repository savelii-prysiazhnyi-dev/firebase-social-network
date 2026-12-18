import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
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
  })
  .transform(data => ({
    ...data,
    FIREBASE_PROJECT_ID:
      data.FIREBASE_PROJECT_ID ?? data.GCLOUD_PROJECT ?? 'demo-twitter-app',
  }))
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== 'production') {
      return;
    }

    const origins = data.CORS_ORIGINS.split(',')
      .map(origin => origin.trim())
      .filter(Boolean);

    for (const origin of origins) {
      if (!origin.startsWith('https://')) {
        ctx.addIssue({
          code: 'custom',
          path: ['CORS_ORIGINS'],
          message: `CORS_ORIGINS entry "${origin}" must use https:// in production`,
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
