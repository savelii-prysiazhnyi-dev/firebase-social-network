import { z } from 'zod';
import { isTrustedGoogleAvatarUrl } from '../../common/utils/storage-url.util.js';

const httpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine(
    value => value.startsWith('https://') || value.startsWith('http://'),
    { message: 'photoURL must use http or https protocol' },
  );

export const syncUserSchema = z
  .object({
    firstName: z.string().trim().min(1).max(60).optional(),
    lastName: z.string().trim().max(60).optional(),
  })
  .strict()
  .optional()
  .default({});

export type SyncUserInput = z.infer<typeof syncUserSchema>;

export const updateProfileSchema = z
  .object({
    firstName: z.string().trim().min(1).max(60).optional(),
    lastName: z.string().trim().max(60).optional(),
    bio: z.string().trim().max(280).optional(),
    photoURL: httpUrlSchema.nullable().optional(),
    photoStoragePath: z.string().trim().min(1).max(512).nullable().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasUrl = typeof data.photoURL === 'string';
    const hasPath = typeof data.photoStoragePath === 'string';

    if (hasUrl && !hasPath && !isTrustedGoogleAvatarUrl(data.photoURL!)) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoStoragePath'],
        message: 'photoStoragePath is required when photoURL is provided',
      });
    }
    if (hasPath && !hasUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoURL'],
        message: 'photoURL is required when photoStoragePath is provided',
      });
    }
    if (data.photoURL === null && hasPath) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoStoragePath'],
        message: 'photoStoragePath must be null when clearing photoURL',
      });
    }
    if (
      data.photoStoragePath === null &&
      data.photoURL !== null &&
      !(hasUrl && isTrustedGoogleAvatarUrl(data.photoURL!))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoURL'],
        message: 'photoURL must be null when clearing photoStoragePath',
      });
    }
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export interface UserProfileResponse {
  uid: string;
  email: string | null;
  firstName: string;
  lastName: string;
  displayName: string;
  bio: string;
  photoURL: string | null;
  photoStoragePath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserProfileResponse {
  uid: string;
  firstName: string;
  lastName: string;
  displayName: string;
  bio: string;
  photoURL: string | null;
  createdAt: string;
}
