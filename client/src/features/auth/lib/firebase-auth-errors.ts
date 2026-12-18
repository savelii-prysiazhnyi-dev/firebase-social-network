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
