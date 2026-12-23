import { Injectable, Logger } from '@nestjs/common';
import {
  type DocumentData,
  type DocumentReference,
  Timestamp,
} from 'firebase-admin/firestore';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import { computeHotScore } from '../posts/utils/hot-score.util.js';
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

    try {
      await docRef.create({
        uid,
        ...data,
        createdAt: now,
        updatedAt: now,
      });
    } catch (err) {
      if (this.isAlreadyExistsError(err)) {
        const existing = await this.findByUid(uid);
        if (existing) {
          return existing;
        }
      }
      throw err;
    }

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

    // 0. Immediately disable Auth account and revoke tokens so no new writes can race deletion
    await this.disableAndRevokeAuthUser(uid);

    // 1. Delete user's reactions across all posts, updating counters on other users' posts
    await this.cleanupUserReactions(uid);

    // 2. Delete or soft-delete user's comments across all posts, preserving reply threads & counts
    await this.cleanupUserComments(uid);

    // 3. Recursively delete user's own posts and their subcollections in bounded pages
    for (;;) {
      const postsSnap = await db
        .collection('posts')
        .where('authorId', '==', uid)
        .select()
        .limit(100)
        .get();
      if (postsSnap.empty) {
        break;
      }
      for (const postDoc of postsSnap.docs) {
        await db.recursiveDelete(postDoc.ref);
      }
      if (postsSnap.size < 100) {
        break;
      }
    }

    // 4. Recursively delete user profile document and subcollections (e.g. notifications)
    await db.recursiveDelete(db.collection(USERS_COLLECTION).doc(uid));

    // 5. Best-effort delete user's Storage objects
    await this.deleteStoragePrefix(`avatars/${uid}/`);
    await this.deleteStoragePrefix(`posts/${uid}/`);

    // 6. Delete Firebase Auth account
    try {
      await this.firebase.auth.deleteUser(uid);
    } catch (err) {
      if (this.getErrorCode(err) !== 'auth/user-not-found') {
        throw err;
      }
    }
  }

  private async disableAndRevokeAuthUser(uid: string): Promise<void> {
    try {
      await this.firebase.auth.updateUser(uid, { disabled: true });
      await this.firebase.auth.revokeRefreshTokens(uid);
    } catch (err) {
      if (this.getErrorCode(err) !== 'auth/user-not-found') {
        this.logger.warn(
          `Failed to disable/revoke Auth user ${uid}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  private async cleanupUserReactions(uid: string): Promise<void> {
    const db = this.firebase.firestore;
    const query = db.collectionGroup('reactions').where('userId', '==', uid);

    for (;;) {
      const snap = await query.limit(BATCH_DELETE_LIMIT).get();
      if (snap.empty) {
        return;
      }

      for (const reactionDoc of snap.docs) {
        const postRef = reactionDoc.ref.parent.parent;
        if (!postRef) {
          await reactionDoc.ref.delete();
          continue;
        }

        await this.removeReactionForDeletedUser(reactionDoc.ref, postRef, uid);
      }

      if (snap.size < BATCH_DELETE_LIMIT) {
        return;
      }
    }
  }

  private async removeReactionForDeletedUser(
    reactionRef: DocumentReference,
    postRef: DocumentReference,
    uid: string,
  ): Promise<void> {
    const db = this.firebase.firestore;

    await db.runTransaction(async tx => {
      const [reactionSnap, postSnap] = await Promise.all([
        tx.get(reactionRef),
        tx.get(postRef),
      ]);

      if (!reactionSnap.exists) {
        return;
      }

      tx.delete(reactionRef);

      if (!postSnap.exists) {
        return;
      }

      const postData = postSnap.data() ?? {};
      if (postData.authorId === uid) {
        return;
      }

      const reactionType: unknown = reactionSnap.data()?.type;
      let likesCount =
        typeof postData.likesCount === 'number' ? postData.likesCount : 0;
      let dislikesCount =
        typeof postData.dislikesCount === 'number' ? postData.dislikesCount : 0;
      const commentsCount =
        typeof postData.commentsCount === 'number' ? postData.commentsCount : 0;

      if (reactionType === 'like') {
        likesCount = Math.max(0, likesCount - 1);
      } else if (reactionType === 'dislike') {
        dislikesCount = Math.max(0, dislikesCount - 1);
      } else {
        return;
      }

      const createdAtMs = this.toMillis(postData.createdAt);
      const hotScore = computeHotScore({
        likesCount,
        dislikesCount,
        commentsCount,
        createdAtMs,
      });

      tx.update(postRef, { likesCount, dislikesCount, hotScore });
    });
  }

  private async cleanupUserComments(uid: string): Promise<void> {
    const db = this.firebase.firestore;
    const query = db.collectionGroup('comments').where('authorId', '==', uid);

    for (;;) {
      const snap = await query.limit(BATCH_DELETE_LIMIT).get();
      if (snap.empty) {
        return;
      }

      // Process replies before top-level comments so parent repliesCount is accurate
      const docs = [...snap.docs].sort((a, b) => {
        const aIsReply = a.data().parentCommentId ? 0 : 1;
        const bIsReply = b.data().parentCommentId ? 0 : 1;
        return aIsReply - bIsReply;
      });

      for (const commentDoc of docs) {
        const postRef = commentDoc.ref.parent.parent;
        if (!postRef) {
          await commentDoc.ref.delete();
          continue;
        }

        await this.removeCommentForDeletedUser(commentDoc.ref, postRef, uid);
      }

      if (snap.size < BATCH_DELETE_LIMIT) {
        return;
      }
    }
  }

  private async removeCommentForDeletedUser(
    commentRef: DocumentReference,
    postRef: DocumentReference,
    uid: string,
  ): Promise<void> {
    const db = this.firebase.firestore;

    await db.runTransaction(async tx => {
      const [commentSnap, postSnap] = await Promise.all([
        tx.get(commentRef),
        tx.get(postRef),
      ]);

      if (!commentSnap.exists) {
        return;
      }

      const commentData = commentSnap.data() ?? {};
      const parentCommentId =
        typeof commentData.parentCommentId === 'string'
          ? commentData.parentCommentId
          : null;

      const parentRef = parentCommentId
        ? postRef.collection('comments').doc(parentCommentId)
        : null;
      const parentSnap = parentRef ? await tx.get(parentRef) : null;

      if (!postSnap.exists) {
        tx.delete(commentRef);
        return;
      }

      const postData = postSnap.data() ?? {};
      if (postData.authorId === uid) {
        tx.delete(commentRef);
        return;
      }

      const now = Timestamp.now();
      const wasAlreadyDeleted = commentData.isDeleted === true;
      const repliesCount =
        typeof commentData.repliesCount === 'number'
          ? commentData.repliesCount
          : 0;

      if (repliesCount > 0) {
        tx.update(commentRef, {
          authorId: '[deleted]',
          text: '[deleted]',
          isDeleted: true,
          updatedAt: now,
        });
        if (wasAlreadyDeleted) {
          return;
        }
      } else {
        tx.delete(commentRef);
      }

      const likesCount =
        typeof postData.likesCount === 'number' ? postData.likesCount : 0;
      const dislikesCount =
        typeof postData.dislikesCount === 'number' ? postData.dislikesCount : 0;
      const prevCommentsCount =
        typeof postData.commentsCount === 'number' ? postData.commentsCount : 0;
      const nextCommentsCount = Math.max(0, prevCommentsCount - 1);
      const createdAtMs = this.toMillis(postData.createdAt);
      const hotScore = computeHotScore({
        likesCount,
        dislikesCount,
        commentsCount: nextCommentsCount,
        createdAtMs,
      });

      tx.update(postRef, {
        commentsCount: nextCommentsCount,
        hotScore,
      });

      if (repliesCount > 0) {
        return;
      }

      if (parentRef && parentSnap?.exists) {
        const parentData = parentSnap.data() ?? {};
        const prevReplies =
          typeof parentData.repliesCount === 'number'
            ? parentData.repliesCount
            : 0;
        const nextReplies = Math.max(0, prevReplies - 1);

        if (parentData.isDeleted === true && nextReplies === 0) {
          tx.delete(parentRef);
        } else {
          tx.update(parentRef, {
            repliesCount: nextReplies,
            updatedAt: now,
          });
        }
      }
    });
  }

  private getErrorCode(err: unknown): string | number | undefined {
    if (typeof err === 'object' && err !== null && 'code' in err) {
      const code = (err as { code?: unknown }).code;
      if (typeof code === 'string' || typeof code === 'number') {
        return code;
      }
    }
    return undefined;
  }

  private isAlreadyExistsError(err: unknown): boolean {
    const code = this.getErrorCode(err);
    return code === 6 || code === 'already-exists';
  }

  private toMillis(value: unknown): number {
    if (value instanceof Timestamp) {
      return value.toMillis();
    }
    return Date.now();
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
