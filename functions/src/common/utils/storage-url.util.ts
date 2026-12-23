import { BadRequestException } from '@nestjs/common';

const GOOGLE_AVATAR_HOST_REGEX = /^lh[0-9]+\.googleusercontent\.com$/;
const STORAGE_OBJECT_PATH_REGEX = /^\/v0\/b\/([^/]+)\/o\/(.+)$/;

export function isTrustedGoogleAvatarUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      GOOGLE_AVATAR_HOST_REGEX.test(parsed.hostname)
    );
  } catch {
    return false;
  }
}

export interface AssertTrustedPhotoUrlOptions {
  expectedBucket: string;
  expectedStoragePath: string | null;
  allowGoogleAvatar?: boolean;
}

function isMatchingEmulatorHost(parsed: URL, emulatorHost: string): boolean {
  if (parsed.protocol !== 'http:') {
    return false;
  }
  if (parsed.host === emulatorHost) {
    return true;
  }
  const [emuHostname, emuPort] = emulatorHost.split(':');
  if (!emuPort) {
    return false;
  }
  const isLoopbackPair =
    (emuHostname === '127.0.0.1' && parsed.hostname === 'localhost') ||
    (emuHostname === 'localhost' && parsed.hostname === '127.0.0.1');
  return isLoopbackPair && parsed.port === emuPort;
}

export function assertTrustedStoragePhotoUrl(
  url: string,
  options: AssertTrustedPhotoUrlOptions,
): void {
  if (options.allowGoogleAvatar && isTrustedGoogleAvatarUrl(url)) {
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BadRequestException('Invalid photoURL');
  }

  const isProdStorageHost =
    parsed.protocol === 'https:' &&
    parsed.hostname === 'firebasestorage.googleapis.com';
  const emulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST?.trim();
  const isEmulatorStorageHost = Boolean(
    emulatorHost && isMatchingEmulatorHost(parsed, emulatorHost),
  );

  if (!isProdStorageHost && !isEmulatorStorageHost) {
    throw new BadRequestException('photoURL must point to Firebase Storage');
  }

  if (!options.expectedStoragePath) {
    throw new BadRequestException(
      'photoStoragePath is required for Firebase Storage URLs',
    );
  }

  const match = STORAGE_OBJECT_PATH_REGEX.exec(parsed.pathname);
  if (!match) {
    throw new BadRequestException(
      'photoURL must be a valid Firebase Storage object URL',
    );
  }

  let bucket: string;
  let objectPath: string;
  try {
    bucket = decodeURIComponent(match[1]);
    objectPath = decodeURIComponent(match[2]);
  } catch {
    throw new BadRequestException('Invalid Firebase Storage object encoding');
  }

  if (bucket !== options.expectedBucket) {
    throw new BadRequestException(
      'photoURL bucket does not match application Storage bucket',
    );
  }

  if (objectPath !== options.expectedStoragePath) {
    throw new BadRequestException(
      'photoURL object path does not match photoStoragePath',
    );
  }
}
