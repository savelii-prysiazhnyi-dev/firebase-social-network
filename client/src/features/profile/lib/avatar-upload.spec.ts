import { describe, expect, it } from 'vitest';
import { MAX_AVATAR_BYTES, validateAvatarFile } from './avatar-upload';

describe('validateAvatarFile', () => {
  it('accepts valid JPEG/PNG/WebP/GIF files within 5 MB', () => {
    expect(validateAvatarFile({ type: 'image/png', size: 1024 })).toEqual({
      ok: true,
      ext: 'png',
    });
    expect(
      validateAvatarFile({ type: 'image/webp', size: MAX_AVATAR_BYTES }),
    ).toEqual({
      ok: true,
      ext: 'webp',
    });
  });

  it('rejects unsupported MIME types', () => {
    const result = validateAvatarFile({ type: 'application/pdf', size: 1024 });
    expect(result.ok).toBe(false);
  });

  it('rejects empty files and files exceeding 5 MB', () => {
    expect(validateAvatarFile({ type: 'image/jpeg', size: 0 }).ok).toBe(false);
    expect(
      validateAvatarFile({ type: 'image/jpeg', size: MAX_AVATAR_BYTES + 1 }).ok,
    ).toBe(false);
  });
});
