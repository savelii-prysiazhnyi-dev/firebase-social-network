import { FirebaseError } from 'firebase/app';
import { ApiError } from '../../../lib/api';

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
    'Network error. Check your connection or local Firebase Emulator.',
};

export function formatAuthError(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof FirebaseError) {
    return FIREBASE_ERROR_MAP[error.code] ?? error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
