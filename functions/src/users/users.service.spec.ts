import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type { UserProfileResponse } from './dto/user.schemas.js';
import type { UsersRepository } from './users.repository.js';
import type { RealtimeService } from '../realtime/realtime.service.js';
import type { AlgoliaService } from '../search/algolia.service.js';
import { UsersService } from './users.service.js';

const mockUser: AuthenticatedUser = {
  uid: 'uid-1',
  email: 'bobby@example.com',
  emailVerified: true,
  phoneNumber: null,
  isVerified: true,
  displayName: 'Bobby Crown',
  photoURL: 'https://lh3.googleusercontent.com/google.jpg',
  signInProvider: 'google.com',
  authTime: Math.floor(Date.now() / 1000),
};

const baseProfile: UserProfileResponse = {
  uid: 'uid-1',
  email: 'bobby@example.com',
  firstName: 'Bobby',
  lastName: 'Crown',
  displayName: 'Bobby Crown',
  bio: '',
  photoURL: 'https://lh3.googleusercontent.com/google.jpg',
  photoStoragePath: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('UsersService', () => {
  let repo: {
    findByUid: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    syncAuthProfile: ReturnType<typeof vi.fn>;
    deleteStorageObject: ReturnType<typeof vi.fn>;
    deleteUserCascade: ReturnType<typeof vi.fn>;
  };
  let realtime: {
    cleanupUserRealtimeData: ReturnType<typeof vi.fn>;
  };
  let algolia: {
    deletePostsByAuthor: ReturnType<typeof vi.fn>;
  };
  let service: UsersService;

  beforeEach(() => {
    repo = {
      findByUid: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      syncAuthProfile: vi.fn().mockResolvedValue(undefined),
      deleteStorageObject: vi.fn().mockResolvedValue(undefined),
      deleteUserCascade: vi.fn().mockResolvedValue(undefined),
    };
    realtime = {
      cleanupUserRealtimeData: vi.fn().mockResolvedValue(undefined),
    };
    algolia = {
      deletePostsByAuthor: vi.fn().mockResolvedValue(undefined),
    };
    service = new UsersService(
      repo as unknown as UsersRepository,
      realtime as unknown as RealtimeService,
      algolia as unknown as AlgoliaService,
      {
        projectId: 'demo',
        storageBucket: 'demo.appspot.com',
        databaseURL: undefined,
      },
    );
  });

  it('syncProfile creates a profile by splitting Google displayName when none exists', async () => {
    repo.findByUid.mockResolvedValue(null);
    repo.create.mockResolvedValue(baseProfile);

    const result = await service.syncProfile(mockUser, {});

    expect(repo.create).toHaveBeenCalledWith('uid-1', {
      email: 'bobby@example.com',
      firstName: 'Bobby',
      lastName: 'Crown',
      displayName: 'Bobby Crown',
      bio: '',
      photoURL: 'https://lh3.googleusercontent.com/google.jpg',
      photoStoragePath: null,
    });
    expect(result).toEqual(baseProfile);
  });

  it('syncProfile returns existing profile idempotently', async () => {
    repo.findByUid.mockResolvedValue(baseProfile);

    const result = await service.syncProfile(mockUser, {
      firstName: 'Ignored',
    });

    expect(repo.create).not.toHaveBeenCalled();
    expect(result).toEqual(baseProfile);
  });

  it('updateMyProfile rejects photoStoragePath belonging to another user', async () => {
    repo.findByUid.mockResolvedValue(baseProfile);

    await expect(
      service.updateMyProfile(mockUser, {
        photoStoragePath: 'avatars/other-uid/evil.png',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('updateMyProfile rejects path traversal in photoStoragePath', async () => {
    repo.findByUid.mockResolvedValue(baseProfile);

    await expect(
      service.updateMyProfile(mockUser, {
        photoStoragePath: 'avatars/uid-1/../other/file.png',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('updateMyProfile deletes replaced avatar from Storage and syncs Auth profile', async () => {
    const oldPath = 'avatars/uid-1/old.png';
    const newPath = 'avatars/uid-1/new.png';
    const oldAvatarUrl = `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(oldPath)}?alt=media`;
    const newAvatarUrl = `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(newPath)}?alt=media`;
    const existingWithAvatar: UserProfileResponse = {
      ...baseProfile,
      photoURL: oldAvatarUrl,
      photoStoragePath: oldPath,
    };
    const updatedProfile: UserProfileResponse = {
      ...existingWithAvatar,
      firstName: 'Robert',
      displayName: 'Robert Crown',
      photoURL: newAvatarUrl,
      photoStoragePath: newPath,
    };

    repo.findByUid.mockResolvedValue(existingWithAvatar);
    repo.update.mockResolvedValue(updatedProfile);

    const result = await service.updateMyProfile(mockUser, {
      firstName: 'Robert',
      photoURL: newAvatarUrl,
      photoStoragePath: newPath,
    });

    expect(repo.syncAuthProfile).toHaveBeenCalledWith('uid-1', {
      displayName: 'Robert Crown',
      photoURL: newAvatarUrl,
    });
    expect(repo.deleteStorageObject).toHaveBeenCalledWith(oldPath);
    expect(result.displayName).toBe('Robert Crown');
  });

  it('updateMyProfile clears photoStoragePath when switching to a Google avatar URL', async () => {
    const existingWithAvatar: UserProfileResponse = {
      ...baseProfile,
      photoURL: `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent('avatars/uid-1/old.png')}?alt=media`,
      photoStoragePath: 'avatars/uid-1/old.png',
    };
    const googleAvatar = 'https://lh3.googleusercontent.com/a/new-google-pic';
    repo.findByUid.mockResolvedValue(existingWithAvatar);
    repo.update.mockResolvedValue({
      ...existingWithAvatar,
      photoURL: googleAvatar,
      photoStoragePath: null,
    });

    await service.updateMyProfile(mockUser, {
      photoURL: googleAvatar,
    });

    expect(repo.update).toHaveBeenCalledWith('uid-1', {
      photoURL: googleAvatar,
      photoStoragePath: null,
    });
    expect(repo.deleteStorageObject).toHaveBeenCalledWith(
      'avatars/uid-1/old.png',
    );
  });

  it('getPublicProfile omits private email and photoStoragePath', async () => {
    repo.findByUid.mockResolvedValue({
      ...baseProfile,
      photoStoragePath: 'avatars/uid-1/pic.png',
    });

    const pub = await service.getPublicProfile('uid-1');

    expect(pub).toEqual({
      uid: 'uid-1',
      firstName: 'Bobby',
      lastName: 'Crown',
      displayName: 'Bobby Crown',
      bio: '',
      photoURL: 'https://lh3.googleusercontent.com/google.jpg',
      createdAt: '2026-01-01T00:00:00.000Z',
    });
    expect('email' in pub).toBe(false);
    expect('photoStoragePath' in pub).toBe(false);
  });

  it('getPublicProfile throws 404 when user does not exist', async () => {
    repo.findByUid.mockResolvedValue(null);

    await expect(service.getPublicProfile('missing')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('deleteMyAccount delegates to deleteUserCascade and cleans up RTDB and Algolia data', async () => {
    await service.deleteMyAccount({
      ...mockUser,
      authTime: Math.floor(Date.now() / 1000),
    });
    expect(repo.deleteUserCascade).toHaveBeenCalledWith('uid-1');
    expect(realtime.cleanupUserRealtimeData).toHaveBeenCalledWith('uid-1');
    expect(algolia.deletePostsByAuthor).toHaveBeenCalledWith('uid-1');
  });

  it('deleteMyAccount rejects stale auth_time older than 5 minutes with 403', async () => {
    await expect(
      service.deleteMyAccount({
        ...mockUser,
        authTime: Math.floor(Date.now() / 1000) - 600,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(repo.deleteUserCascade).not.toHaveBeenCalled();
  });
});
