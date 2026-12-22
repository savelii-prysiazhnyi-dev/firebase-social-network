import { z } from 'zod';

const emailField = z
  .string()
  .trim()
  .min(1, 'Email is required.')
  .email('Enter a valid email address.');

export const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, 'Password is required.'),
});

export type SignInFormValues = z.infer<typeof signInSchema>;

export const signUpSchema = z.object({
  email: emailField,
  password: z.string().min(6, 'Password must be at least 6 characters.'),
});

export type SignUpFormValues = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({
  email: emailField,
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;

export const completeProfileSchema = z.object({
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

export type CompleteProfileFormValues = z.infer<typeof completeProfileSchema>;

export const phoneNumberSchema = z.object({
  phoneNumber: z
    .string()
    .trim()
    .regex(
      /^\+[1-9]\d{6,14}$/,
      'Enter a valid phone number in international format (e.g. +16505551234).',
    ),
});

export type PhoneNumberFormValues = z.infer<typeof phoneNumberSchema>;

export const phoneOtpSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
});

export type PhoneOtpFormValues = z.infer<typeof phoneOtpSchema>;
