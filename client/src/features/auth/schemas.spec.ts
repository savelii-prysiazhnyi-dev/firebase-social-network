import { describe, expect, it } from 'vitest';
import {
  completeProfileSchema,
  forgotPasswordSchema,
  phoneNumberSchema,
  phoneOtpSchema,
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

  it('validates E.164 phone numbers and rejects invalid formats', () => {
    const valid = phoneNumberSchema.safeParse({
      phoneNumber: '  +16505551234  ',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.phoneNumber).toBe('+16505551234');
    }

    expect(
      phoneNumberSchema.safeParse({ phoneNumber: '6505551234' }).success,
    ).toBe(false);
    expect(
      phoneNumberSchema.safeParse({ phoneNumber: '+0123456' }).success,
    ).toBe(false);
    expect(phoneNumberSchema.safeParse({ phoneNumber: '+123' }).success).toBe(
      false,
    );
    expect(
      phoneNumberSchema.safeParse({ phoneNumber: '+1 650 555 1234' }).success,
    ).toBe(false);
  });

  it('validates 6-digit numeric SMS OTP codes', () => {
    const valid = phoneOtpSchema.safeParse({ code: ' 123456 ' });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.code).toBe('123456');
    }

    expect(phoneOtpSchema.safeParse({ code: '12345' }).success).toBe(false);
    expect(phoneOtpSchema.safeParse({ code: '1234567' }).success).toBe(false);
    expect(phoneOtpSchema.safeParse({ code: '12ab56' }).success).toBe(false);
  });
});
