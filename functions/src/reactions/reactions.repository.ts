import { Injectable } from '@nestjs/common';
import { type DocumentData, Timestamp } from 'firebase-admin/firestore';
import { RepositoryError } from '../common/errors/repository-error.js';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import type { PostReactionType } from '../posts/dto/post.schemas.js';
import { computeHotScore } from '../posts/utils/hot-score.util.js';
import type { ReactionMutationResponse } from './dto/reaction.schemas.js';

const POSTS_COLLECTION = 'posts';
const REACTIONS_SUBCOLLECTION = 'reactions';

export interface SetReactionResult {
  response: ReactionMutationResponse;
  postAuthorId: string | null;
  postTitle: string;
  changed: boolean;
}

@Injectable()
export class ReactionsRepository {
  constructor(private readonly firebase: FirebaseAdminService) {}

  async setReactionTransactional(
    postId: string,
    uid: string,
    type: PostReactionType,
  ): Promise<SetReactionResult> {
    const db = this.firebase.firestore;
    const postRef = db.collection(POSTS_COLLECTION).doc(postId);
    const reactionRef = postRef.collection(REACTIONS_SUBCOLLECTION).doc(uid);

    return db.runTransaction(async tx => {
      const [postSnap, reactionSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(reactionRef),
      ]);

      if (!postSnap.exists) {
        throw new RepositoryError('post_missing');
      }

      const postData = postSnap.data() ?? {};
      const postAuthorId =
        typeof postData.authorId === 'string' && postData.authorId
          ? postData.authorId
          : null;
      const postTitle =
        typeof postData.title === 'string' ? postData.title : '';
      const likesCount = this.toCount(postData.likesCount);
      const dislikesCount = this.toCount(postData.dislikesCount);
      const commentsCount = this.toCount(postData.commentsCount);
      const createdAtMs = this.toMillis(postData.createdAt);
      const currentHotScore =
        typeof postData.hotScore === 'number'
          ? postData.hotScore
          : computeHotScore({
              likesCount,
              commentsCount,
              dislikesCount,
              createdAtMs,
            });

      const previousType = reactionSnap.exists
        ? this.toReactionType(reactionSnap.data())
        : null;

      if (previousType === type) {
        return {
          response: {
            postId,
            myReaction: type,
            likesCount,
            dislikesCount,
            hotScore: currentHotScore,
          },
          postAuthorId,
          postTitle,
          changed: false,
        };
      }

      const nextLikes = Math.max(
        0,
        likesCount +
          (type === 'like' ? 1 : 0) -
          (previousType === 'like' ? 1 : 0),
      );
      const nextDislikes = Math.max(
        0,
        dislikesCount +
          (type === 'dislike' ? 1 : 0) -
          (previousType === 'dislike' ? 1 : 0),
      );
      const nextHotScore = computeHotScore({
        likesCount: nextLikes,
        commentsCount,
        dislikesCount: nextDislikes,
        createdAtMs,
      });

      const now = Timestamp.now();
      if (reactionSnap.exists) {
        tx.update(reactionRef, {
          type,
          updatedAt: now,
        });
      } else {
        tx.set(reactionRef, {
          type,
          userId: uid,
          createdAt: now,
          updatedAt: now,
        });
      }

      tx.update(postRef, {
        likesCount: nextLikes,
        dislikesCount: nextDislikes,
        hotScore: nextHotScore,
      });

      return {
        response: {
          postId,
          myReaction: type,
          likesCount: nextLikes,
          dislikesCount: nextDislikes,
          hotScore: nextHotScore,
        },
        postAuthorId,
        postTitle,
        changed: true,
      };
    });
  }

  async removeReactionTransactional(
    postId: string,
    uid: string,
  ): Promise<void> {
    const db = this.firebase.firestore;
    const postRef = db.collection(POSTS_COLLECTION).doc(postId);
    const reactionRef = postRef.collection(REACTIONS_SUBCOLLECTION).doc(uid);

    await db.runTransaction(async tx => {
      const [postSnap, reactionSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(reactionRef),
      ]);

      if (!postSnap.exists) {
        throw new RepositoryError('post_missing');
      }

      if (!reactionSnap.exists) {
        return;
      }

      const postData = postSnap.data() ?? {};
      const likesCount = this.toCount(postData.likesCount);
      const dislikesCount = this.toCount(postData.dislikesCount);
      const commentsCount = this.toCount(postData.commentsCount);
      const createdAtMs = this.toMillis(postData.createdAt);
      const previousType = this.toReactionType(reactionSnap.data());

      const nextLikes = Math.max(
        0,
        likesCount - (previousType === 'like' ? 1 : 0),
      );
      const nextDislikes = Math.max(
        0,
        dislikesCount - (previousType === 'dislike' ? 1 : 0),
      );
      const nextHotScore = computeHotScore({
        likesCount: nextLikes,
        commentsCount,
        dislikesCount: nextDislikes,
        createdAtMs,
      });

      tx.delete(reactionRef);
      tx.update(postRef, {
        likesCount: nextLikes,
        dislikesCount: nextDislikes,
        hotScore: nextHotScore,
      });
    });
  }

  private toCount(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.floor(value))
      : 0;
  }

  private toReactionType(
    data: DocumentData | undefined,
  ): PostReactionType | null {
    const type: unknown = data?.type;
    if (type === 'like' || type === 'dislike') {
      return type;
    }
    return null;
  }

  private toMillis(value: unknown): number {
    if (value instanceof Timestamp) {
      return value.toMillis();
    }
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? Date.now() : parsed;
    }
    return Date.now();
  }
}
