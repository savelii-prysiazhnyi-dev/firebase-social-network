import { BadRequestException } from '@nestjs/common';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertTrustedStoragePhotoUrl,
  isTrustedGoogleAvatarUrl,
} from './storage-url.util.js';

describe('storage-url.util', () => {
  const originalEmulatorHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST;

  afterEach(() => {
    if (originalEmulatorHost === undefined) {
      delete process.env.FIREBASE_STORAGE_EMULATOR_HOST;
    } else {
      process.env.FIREBASE_STORAGE_EMULATOR_HOST = originalEmulatorHost;
    }
  });

  it('accepts valid Firebase Storage URL matching configured bucket and photoStoragePath', () => {
    const path = 'posts/uid-1/post-1/photo_1.jpg';
    const url = `https://firebasestorage.googleapis.com/v0/b/my-app.firebasestorage.app/o/${encodeURIComponent(path)}?alt=media&token=abc`;

    expect(() =>
      assertTrustedStoragePhotoUrl(url, {
        expectedBucket: 'my-app.firebasestorage.app',
        expectedStoragePath: path,
      }),
    ).not.toThrow();
  });

  it('rejects cross-bucket Firebase Storage URLs', () => {
    const path = 'posts/uid-1/post-1/photo_1.jpg';
    const url = `https://firebasestorage.googleapis.com/v0/b/attacker-project.appspot.com/o/${encodeURIComponent(path)}?alt=media`;

    expect(() =>
      assertTrustedStoragePhotoUrl(url, {
        expectedBucket: 'my-app.firebasestorage.app',
        expectedStoragePath: path,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects Firebase Storage URLs whose object path does not match photoStoragePath', () => {
    const url = `https://firebasestorage.googleapis.com/v0/b/my-app.appspot.com/o/${encodeURIComponent('posts/uid-2/other/pic.jpg')}?alt=media`;

    expect(() =>
      assertTrustedStoragePhotoUrl(url, {
        expectedBucket: 'my-app.appspot.com',
        expectedStoragePath: 'posts/uid-1/post-1/pic.jpg',
      }),
    ).toThrow(BadRequestException);
  });

  it('accepts emulator URLs only when host and port match FIREBASE_STORAGE_EMULATOR_HOST', () => {
    process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';
    const path = 'avatars/uid-1/avatar.png';
    const validUrl = `http://127.0.0.1:9199/v0/b/demo-twitter-app.appspot.com/o/${encodeURIComponent(path)}?alt=media`;
    const wrongPortUrl = `http://127.0.0.1:9999/v0/b/demo-twitter-app.appspot.com/o/${encodeURIComponent(path)}?alt=media`;

    expect(() =>
      assertTrustedStoragePhotoUrl(validUrl, {
        expectedBucket: 'demo-twitter-app.appspot.com',
        expectedStoragePath: path,
      }),
    ).not.toThrow();

    expect(() =>
      assertTrustedStoragePhotoUrl(wrongPortUrl, {
        expectedBucket: 'demo-twitter-app.appspot.com',
        expectedStoragePath: path,
      }),
    ).toThrow(BadRequestException);
  });

  it('allows trusted Google avatar hosts only when allowGoogleAvatar is true', () => {
    expect(
      isTrustedGoogleAvatarUrl('https://lh3.googleusercontent.com/a/avatar'),
    ).toBe(true);
    expect(
      isTrustedGoogleAvatarUrl('https://evil.googleusercontent.com/a/avatar'),
    ).toBe(false);

    expect(() =>
      assertTrustedStoragePhotoUrl(
        'https://lh3.googleusercontent.com/a/avatar',
        {
          expectedBucket: 'my-app.appspot.com',
          expectedStoragePath: null,
          allowGoogleAvatar: true,
        },
      ),
    ).not.toThrow();

    expect(() =>
      assertTrustedStoragePhotoUrl(
        'https://lh3.googleusercontent.com/a/avatar',
        {
          expectedBucket: 'my-app.appspot.com',
          expectedStoragePath: null,
          allowGoogleAvatar: false,
        },
      ),
    ).toThrow(BadRequestException);
  });
});
