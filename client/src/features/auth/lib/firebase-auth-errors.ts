import { FirebaseError } from 'firebase/app';
import { ApiError } from '../../../lib/api';

const GENERIC_ERROR_MESSAGE = 'Something went wrong. Please try again.';

const FIREBASE_ERROR_MAP: Record<string, string> = {
  'auth/invalid-credential': 'Incorrect email or password.',
  'auth/user-not-found': 'No account found with this email.',
  'auth/wrong-password': 'Incorrect password.',
  'auth/email-already-in-use': 'An account with this email already exists.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/popup-closed-by-user': 'Sign-in popup was closed before completing.',
  'auth/cancelled-popup-request': 'Sign-in request was cancelled.',
  'auth/too-many-requests': 'Too many attempts. Please try again shortly.',
  'auth/requires-recent-login':
    'For security, please sign out and sign back in before retrying.',
  'auth/network-request-failed':
    'Network error. Please check your connection and try again.',
  'auth/invalid-phone-number':
    'Enter a valid phone number in international format (e.g. +16505551234).',
  'auth/missing-phone-number': 'Please enter your phone number.',
  'auth/quota-exceeded':
    'SMS verification limit reached. Please try again later.',
  'auth/invalid-verification-code':
    'Incorrect verification code. Please check and try again.',
  'auth/code-expired':
    'Verification code has expired. Please request a new code.',
  'auth/captcha-check-failed':
    'Security verification failed. Please try again.',
  'auth/operation-not-allowed':
    'Phone sign-in is not available for this region or is currently disabled.',
};

export function formatAuthError(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }

  if (error instanceof FirebaseError) {
    const mapped = FIREBASE_ERROR_MAP[error.code];
    if (mapped) {
      return mapped;
    }
    if (import.meta.env.DEV) {
      console.error('[Auth] Unmapped Firebase error:', error.code, error);
    }
    return GENERIC_ERROR_MESSAGE;
  }

  if (import.meta.env.DEV && error instanceof Error) {
    console.error('[Auth] Unexpected error:', error);
  }

  return GENERIC_ERROR_MESSAGE;
}
