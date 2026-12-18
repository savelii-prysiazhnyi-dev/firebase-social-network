import { Injectable, Logger } from '@nestjs/common';
import {
  type DocumentData,
  type Query,
  Timestamp,
} from 'firebase-admin/firestore';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import type { UserProfileResponse } from './dto/user.schemas.js';

export type CreateUserRecord = Omit<
  UserProfileResponse,
  'uid' | 'createdAt' | 'updatedAt'
>;

export type UpdateUserRecord = Partial<CreateUserRecord>;

const USERS_COLLECTION = 'users';
const BATCH_DELETE_LIMIT = 400;

@Injectable()
export class UsersRepository {
  private readonly logger = new Logger(UsersRepository.name);

  constructor(private readonly firebase: FirebaseAdminService) {}

  async findByUid(uid: string): Promise<UserProfileResponse | null> {
    const snap = await this.firebase.firestore
      .collection(USERS_COLLECTION)
      .doc(uid)
      .get();

    if (!snap.exists) {
      return null;
    }

    return this.toProfileResponse(uid, snap.data() ?? {});
  }

  async create(
    uid: string,
    data: CreateUserRecord,
  ): Promise<UserProfileResponse> {
    const now = Timestamp.now();
    const docRef = this.firebase.firestore
      .collection(USERS_COLLECTION)
      .doc(uid);

    await docRef.set({
      uid,
      ...data,
      createdAt: now,
      updatedAt: now,
    });

    const iso = now.toDate().toISOString();
    return {
      uid,
      ...data,
      createdAt: iso,
      updatedAt: iso,
    };
  }

  async update(
    uid: string,
    patch: UpdateUserRecord,
  ): Promise<UserProfileResponse> {
    const now = Timestamp.now();
    const docRef = this.firebase.firestore
      .collection(USERS_COLLECTION)
      .doc(uid);

    await docRef.update({
      ...patch,
      updatedAt: now,
    });

    const updated = await docRef.get();
    return this.toProfileResponse(uid, updated.data() ?? {});
  }

  async syncAuthProfile(
    uid: string,
    data: { displayName?: string; photoURL?: string | null },
  ): Promise<void> {
    try {
      await this.firebase.auth.updateUser(uid, {
        ...(data.displayName !== undefined
          ? { displayName: data.displayName }
          : {}),
        ...(data.photoURL !== undefined ? { photoURL: data.photoURL } : {}),
      });
    } catch (err) {
      this.logger.warn(
        `Failed to sync Auth profile for ${uid}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async deleteStorageObject(storagePath: string): Promise<void> {
    try {
      await this.firebase.storage
        .bucket()
        .file(storagePath)
        .delete({ ignoreNotFound: true });
    } catch (err) {
      this.logger.warn(
        `Failed to delete storage object ${storagePath}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async deleteStoragePrefix(prefix: string): Promise<void> {
    try {
      await this.firebase.storage.bucket().deleteFiles({ prefix });
    } catch (err) {
      this.logger.warn(
        `Failed to delete storage prefix ${prefix}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async deleteUserCascade(uid: string): Promise<void> {
    const db = this.firebase.firestore;

    // 1. Delete user's reactions across all posts (Collection Group Query)
    await this.deleteQueryInBatches(
      db.collectionGroup('reactions').where('userId', '==', uid),
    );

    // 2. Delete user's comments across all posts (Collection Group Query)
    await this.deleteQueryInBatches(
      db.collectionGroup('comments').where('authorId', '==', uid),
    );

    // 3. Recursively delete user's posts and their subcollections
    const postsSnap = await db
      .collection('posts')
      .where('authorId', '==', uid)
      .get();
    for (const postDoc of postsSnap.docs) {
      await db.recursiveDelete(postDoc.ref);
    }

    // 4. Delete user profile document
    await db.collection(USERS_COLLECTION).doc(uid).delete();

    // 5. Best-effort delete user's Storage objects
    await this.deleteStoragePrefix(`avatars/${uid}/`);
    await this.deleteStoragePrefix(`posts/${uid}/`);

    // 6. Delete Firebase Auth account
    try {
      await this.firebase.auth.deleteUser(uid);
    } catch (err) {
      const code =
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        typeof err.code === 'string'
          ? err.code
          : '';
      if (code !== 'auth/user-not-found') {
        throw err;
      }
    }
  }

  private async deleteQueryInBatches(query: Query): Promise<void> {
    for (;;) {
      const snap = await query.limit(BATCH_DELETE_LIMIT).get();
      if (snap.empty) {
        return;
      }
      const batch = this.firebase.firestore.batch();
      for (const doc of snap.docs) {
        batch.delete(doc.ref);
      }
      await batch.commit();
      if (snap.size < BATCH_DELETE_LIMIT) {
        return;
      }
    }
  }

  private toProfileResponse(
    uid: string,
    data: DocumentData,
  ): UserProfileResponse {
    return {
      uid,
      email: typeof data.email === 'string' ? data.email : null,
      firstName: typeof data.firstName === 'string' ? data.firstName : '',
      lastName: typeof data.lastName === 'string' ? data.lastName : '',
      displayName: typeof data.displayName === 'string' ? data.displayName : '',
      bio: typeof data.bio === 'string' ? data.bio : '',
      photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
      photoStoragePath:
        typeof data.photoStoragePath === 'string'
          ? data.photoStoragePath
          : null,
      createdAt: this.toIsoString(data.createdAt),
      updatedAt: this.toIsoString(data.updatedAt),
    };
  }

  private toIsoString(value: unknown): string {
    if (value instanceof Timestamp) {
      return value.toDate().toISOString();
    }
    if (typeof value === 'string') {
      return value;
    }
    return new Date().toISOString();
  }
}
