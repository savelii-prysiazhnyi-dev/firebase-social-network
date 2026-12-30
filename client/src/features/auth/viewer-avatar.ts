export function viewerAvatar(
  profile: { photoURL: string | null } | null,
  user: { photoURL: string | null } | null,
) {
  return profile ? profile.photoURL : (user?.photoURL ?? null);
}
