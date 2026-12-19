import { z } from 'zod';

export const editProfileSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, 'First name is required.')
    .max(60, 'First name must be 60 characters or fewer.'),
  lastName: z
    .string()
    .trim()
    .max(60, 'Last name must be 60 characters or fewer.'),
  bio: z.string().trim().max(280, 'Bio must be 280 characters or fewer.'),
});

export type EditProfileFormValues = z.infer<typeof editProfileSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.'),
});

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>;
