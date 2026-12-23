import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import {
  assertTrustedStoragePhotoUrl,
  isTrustedGoogleAvatarUrl,
} from '../common/utils/storage-url.util.js';
import { firebaseConfig } from '../config/firebase.config.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AlgoliaService } from '../search/algolia.service.js';
import type {
  PublicUserProfileResponse,
  SyncUserInput,
  UpdateProfileInput,
  UserProfileResponse,
} from './dto/user.schemas.js';
import { type UpdateUserRecord, UsersRepository } from './users.repository.js';

const AVATAR_FILE_SEGMENT_REGEX =
  /^[a-zA-Z0-9_-]{1,120}\.(jpg|jpeg|png|webp|gif)$/;
const DELETE_ACCOUNT_MAX_AUTH_AGE_SECONDS = 300;

@Injectable()
export class UsersService {
  constructor(
    private readonly usersRepository: UsersRepository,
    private readonly realtimeService: RealtimeService,
    private readonly algoliaService: AlgoliaService,
    @Inject(firebaseConfig.KEY)
    private readonly fbConfig: ConfigType<typeof firebaseConfig>,
  ) {}

  async syncProfile(
    user: AuthenticatedUser,
    input: SyncUserInput = {},
  ): Promise<UserProfileResponse> {
    const existing = await this.usersRepository.findByUid(user.uid);
    if (existing) {
      if (user.email && existing.email !== user.email) {
        return this.usersRepository.update(user.uid, { email: user.email });
      }
      return existing;
    }

    const { firstName, lastName } = this.deriveInitialName(user, input);
    const displayName = this.buildDisplayName(firstName, lastName);

    const created = await this.usersRepository.create(user.uid, {
      email: user.email,
      firstName,
      lastName,
      displayName,
      bio: '',
      photoURL: user.photoURL,
      photoStoragePath: null,
    });

    if (displayName && displayName !== user.displayName) {
      await this.usersRepository.syncAuthProfile(user.uid, { displayName });
    }

    return created;
  }

  async getMyProfile(user: AuthenticatedUser): Promise<UserProfileResponse> {
    const existing = await this.usersRepository.findByUid(user.uid);
    if (existing) {
      return existing;
    }
    return this.syncProfile(user, {});
  }

  async updateMyProfile(
    user: AuthenticatedUser,
    input: UpdateProfileInput,
  ): Promise<UserProfileResponse> {
    const current = await this.getMyProfile(user);

    if (
      input.photoStoragePath !== undefined &&
      input.photoStoragePath !== null
    ) {
      this.assertValidAvatarStoragePath(user.uid, input.photoStoragePath);
    }
    if (typeof input.photoURL === 'string') {
      assertTrustedStoragePhotoUrl(input.photoURL, {
        expectedBucket: this.fbConfig.storageBucket,
        expectedStoragePath:
          typeof input.photoStoragePath === 'string'
            ? input.photoStoragePath
            : null,
        allowGoogleAvatar: true,
      });
    }

    const nextFirstName = input.firstName ?? current.firstName;
    const nextLastName = input.lastName ?? current.lastName;
    const nextDisplayName = this.buildDisplayName(nextFirstName, nextLastName);

    const patch: UpdateUserRecord = {};
    if (input.firstName !== undefined) {
      patch.firstName = input.firstName;
    }
    if (input.lastName !== undefined) {
      patch.lastName = input.lastName;
    }
    if (input.firstName !== undefined || input.lastName !== undefined) {
      patch.displayName = nextDisplayName;
    }
    if (input.bio !== undefined) {
      patch.bio = input.bio;
    }
    if (input.photoURL !== undefined) {
      patch.photoURL = input.photoURL;
      if (input.photoURL === null || isTrustedGoogleAvatarUrl(input.photoURL)) {
        patch.photoStoragePath = null;
      }
    }
    if (input.photoStoragePath !== undefined) {
      patch.photoStoragePath = input.photoStoragePath;
    }

    if (Object.keys(patch).length === 0) {
      return current;
    }

    const updated = await this.usersRepository.update(user.uid, patch);

    const authSync: { displayName?: string; photoURL?: string | null } = {};
    if (patch.displayName !== undefined) {
      authSync.displayName = patch.displayName;
    }
    if (patch.photoURL !== undefined) {
      authSync.photoURL = patch.photoURL;
    }
    if (Object.keys(authSync).length > 0) {
      await this.usersRepository.syncAuthProfile(user.uid, authSync);
    }

    const oldPath = current.photoStoragePath;
    const newPath = updated.photoStoragePath;
    if (oldPath && oldPath !== newPath) {
      await this.usersRepository.deleteStorageObject(oldPath);
    }

    return updated;
  }

  async getPublicProfile(uid: string): Promise<PublicUserProfileResponse> {
    const profile = await this.usersRepository.findByUid(uid);
    if (!profile) {
      throw new NotFoundException('User not found');
    }

    return {
      uid: profile.uid,
      firstName: profile.firstName,
      lastName: profile.lastName,
      displayName: profile.displayName,
      bio: profile.bio,
      photoURL: profile.photoURL,
      createdAt: profile.createdAt,
    };
  }

  async deleteMyAccount(user: AuthenticatedUser): Promise<void> {
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (
      user.authTime === null ||
      nowSeconds - user.authTime > DELETE_ACCOUNT_MAX_AUTH_AGE_SECONDS
    ) {
      throw new ForbiddenException(
        'Recent re-authentication is required to delete your account',
      );
    }

    await this.usersRepository.deleteUserCascade(user.uid);
    await Promise.all([
      this.realtimeService.cleanupUserRealtimeData(user.uid),
      this.algoliaService.deletePostsByAuthor(user.uid),
    ]);
  }

  private assertValidAvatarStoragePath(uid: string, path: string): void {
    const prefix = `avatars/${uid}/`;
    if (!path.startsWith(prefix)) {
      throw new BadRequestException(
        'photoStoragePath must belong to the current user avatar directory',
      );
    }
    const fileName = path.slice(prefix.length);
    if (
      !fileName ||
      fileName === '.' ||
      fileName.length > 128 ||
      fileName.includes('/') ||
      fileName.includes('..') ||
      !AVATAR_FILE_SEGMENT_REGEX.test(fileName)
    ) {
      throw new BadRequestException('Invalid avatar storage file name');
    }
  }

  private deriveInitialName(
    user: AuthenticatedUser,
    input: SyncUserInput,
  ): { firstName: string; lastName: string } {
    if (input.firstName) {
      return {
        firstName: input.firstName,
        lastName: input.lastName ?? '',
      };
    }

    if (user.displayName) {
      const parts = user.displayName.trim().split(/\s+/);
      return {
        firstName: parts[0] || 'User',
        lastName: parts.slice(1).join(' '),
      };
    }

    if (user.email) {
      const localPart = user.email.split('@')[0]?.trim();
      if (localPart) {
        return { firstName: localPart.slice(0, 60), lastName: '' };
      }
    }

    return { firstName: 'User', lastName: '' };
  }

  private buildDisplayName(firstName: string, lastName: string): string {
    return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ');
  }
}
