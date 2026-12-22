import { FirebaseError } from 'firebase/app';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../../../lib/api';
import { formatAuthError } from './firebase-auth-errors';

describe('formatAuthError', () => {
  it('returns friendly messages for known Firebase Auth error codes', () => {
    const err = new FirebaseError(
      'auth/invalid-credential',
      'Firebase: Error (auth/invalid-credential).',
    );
    expect(formatAuthError(err)).toBe('Incorrect email or password.');
  });

  it('never leaks raw unmapped FirebaseError messages to the UI', () => {
    const err = new FirebaseError(
      'auth/api-key-not-valid.-please-pass-a-valid-api-key.',
      'Firebase: Error (auth/api-key-not-valid.-please-pass-a-valid-api-key.).',
    );
    const formatted = formatAuthError(err);
    expect(formatted).toBe('Something went wrong. Please try again.');
    expect(formatted).not.toContain('Firebase:');
    expect(formatted).not.toContain('api-key');
  });

  it('preserves structured ApiError messages from the backend', () => {
    const err = new ApiError({
      statusCode: 400,
      error: 'Bad Request',
      message: 'First name is required',
    });
    expect(formatAuthError(err)).toBe('First name is required');
  });

  it('maps Firebase Phone Auth error codes to friendly messages', () => {
    expect(
      formatAuthError(
        new FirebaseError('auth/invalid-verification-code', 'raw'),
      ),
    ).toBe('Incorrect verification code. Please check and try again.');
    expect(formatAuthError(new FirebaseError('auth/code-expired', 'raw'))).toBe(
      'Verification code has expired. Please request a new code.',
    );
    expect(
      formatAuthError(new FirebaseError('auth/invalid-phone-number', 'raw')),
    ).toBe(
      'Enter a valid phone number in international format (e.g. +16505551234).',
    );
  });
});
