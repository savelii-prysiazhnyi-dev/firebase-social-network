import type { RequestWithId } from '../middleware/request-id.middleware.js';

export interface AuthenticatedUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  isVerified: boolean;
  displayName: string | null;
  photoURL: string | null;
  signInProvider: string | null;
  authTime: number | null;
}

export type AuthenticatedRequest = RequestWithId & {
  user?: AuthenticatedUser;
};
