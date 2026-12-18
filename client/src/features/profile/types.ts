export interface PublicUserProfile {
  uid: string;
  firstName: string;
  lastName: string;
  displayName: string;
  bio: string;
  photoURL: string | null;
  createdAt: string;
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  bio?: string;
  photoURL?: string | null;
  photoStoragePath?: string | null;
}
