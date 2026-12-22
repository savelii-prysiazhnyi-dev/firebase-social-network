import { BadRequestException } from '@nestjs/common';

export function isTrustedGoogleAvatarUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'googleusercontent.com' ||
        parsed.hostname.endsWith('.googleusercontent.com'))
    );
  } catch {
    return false;
  }
}

export function assertTrustedStoragePhotoUrl(
  url: string,
  allowGoogleAvatar = false,
): void {
  if (allowGoogleAvatar && isTrustedGoogleAvatarUrl(url)) {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BadRequestException('Invalid photoURL');
  }

  if (
    parsed.protocol === 'https:' &&
    parsed.hostname === 'firebasestorage.googleapis.com'
  ) {
    return;
  }

  const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST?.trim();
  if (
    emulatorHost &&
    parsed.protocol === 'http:' &&
    (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
  ) {
    return;
  }

  throw new BadRequestException('photoURL must point to Firebase Storage');
}
