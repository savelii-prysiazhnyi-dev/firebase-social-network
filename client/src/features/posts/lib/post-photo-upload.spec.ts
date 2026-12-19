import { describe, expect, it } from 'vitest';
import {
  MAX_POST_PHOTO_BYTES,
  validatePostPhotoFile,
} from './post-photo-upload';

describe('validatePostPhotoFile', () => {
  it('accepts valid image MIME types within size limit', () => {
    expect(validatePostPhotoFile({ type: 'image/webp', size: 1024 })).toEqual({
      ok: true,
      ext: 'webp',
    });
    expect(
      validatePostPhotoFile({ type: 'image/jpeg', size: 500_000 }),
    ).toEqual({ ok: true, ext: 'jpg' });
  });

  it('rejects unsupported MIME types', () => {
    const res = validatePostPhotoFile({ type: 'image/svg+xml', size: 512 });
    expect(res.ok).toBe(false);
  });

  it('rejects empty or oversized files', () => {
    expect(validatePostPhotoFile({ type: 'image/png', size: 0 }).ok).toBe(
      false,
    );
    expect(
      validatePostPhotoFile({
        type: 'image/png',
        size: MAX_POST_PHOTO_BYTES + 1,
      }).ok,
    ).toBe(false);
  });
});
