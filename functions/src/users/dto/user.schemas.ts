import { z } from 'zod';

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
  .strict();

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
