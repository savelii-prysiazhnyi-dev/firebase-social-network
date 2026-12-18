import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../../../lib/firebase';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export type AvatarValidationResult =
  { ok: true; ext: string } | { ok: false; error: string };

export function validateAvatarFile(file: {
  type: string;
  size: number;
}): AvatarValidationResult {
  const ext = MIME_TO_EXT[file.type];
  if (!ext) {
    return {
      ok: false,
      error: 'Unsupported image format. Please use JPEG, PNG, WebP, or GIF.',
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: 'Selected image file is empty.' };
  }
  if (file.size > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      error: 'Avatar image must be 5 MB or smaller.',
    };
  }
  return { ok: true, ext };
}

export interface UploadedAvatar {
  photoURL: string;
  photoStoragePath: string;
}

export async function uploadUserAvatar(
  uid: string,
  file: File,
): Promise<UploadedAvatar> {
  const validation = validateAvatarFile(file);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const fileId = crypto.randomUUID();
  const photoStoragePath = `avatars/${uid}/${fileId}.${validation.ext}`;
  const storageRef = ref(storage, photoStoragePath);

  await uploadBytes(storageRef, file, { contentType: file.type });
  const photoURL = await getDownloadURL(storageRef);

  return { photoURL, photoStoragePath };
}
