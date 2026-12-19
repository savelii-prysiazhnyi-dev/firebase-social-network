import { describe, expect, it } from 'vitest';
import {
  completeProfileSchema,
  forgotPasswordSchema,
  signInSchema,
  signUpSchema,
} from './schemas';

describe('auth form schemas', () => {
  it('trims and validates sign-in input', () => {
    const result = signInSchema.safeParse({
      email: '  alice@example.com  ',
      password: 'secret',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe('alice@example.com');
    }
  });

  it('rejects short passwords on sign-up', () => {
    const result = signUpSchema.safeParse({
      email: 'alice@example.com',
      password: '123',
    });
    expect(result.success).toBe(false);
  });

  it('validates forgot password email', () => {
    expect(forgotPasswordSchema.safeParse({ email: 'bad' }).success).toBe(
      false,
    );
    expect(forgotPasswordSchema.safeParse({ email: 'a@b.co' }).success).toBe(
      true,
    );
  });

  it('rejects blank first name and oversized bio in completeProfileSchema', () => {
    expect(
      completeProfileSchema.safeParse({
        firstName: '   ',
        lastName: '',
        bio: '',
      }).success,
    ).toBe(false);

    expect(
      completeProfileSchema.safeParse({
        firstName: 'Alice',
        lastName: 'Liddell',
        bio: 'a'.repeat(281),
      }).success,
    ).toBe(false);
  });
});
