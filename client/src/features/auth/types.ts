export interface UserProfile {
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

export interface SyncUserInput {
  firstName?: string;
  lastName?: string;
}

export type AuthModalStep =
  | 'sign-in'
  | 'sign-up'
  | 'phone-auth'
  | 'forgot-password'
  | 'verify-email'
  | 'complete-profile';
