import { Injectable } from '@nestjs/common';
import {
  type DocumentData,
  FieldPath,
  Timestamp,
} from 'firebase-admin/firestore';
import { RepositoryError } from '../common/errors/repository-error.js';
import { isValidDocumentId } from '../common/pipes/document-id.pipe.js';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import type { PostAuthorSummary } from '../posts/dto/post.schemas.js';
import { computeHotScore } from '../posts/utils/hot-score.util.js';

const POSTS_COLLECTION = 'posts';
const COMMENTS_SUBCOLLECTION = 'comments';
const USERS_COLLECTION = 'users';

export interface CommentRecord {
  id: string;
  postId: string;
  authorId: string;
  text: string;
  parentCommentId: string | null;
  repliesCount: number;
  isEdited: boolean;
  isDeleted: boolean;
  createdAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedCommentRecords {
  items: CommentRecord[];
  nextCursor: string | null;
}

export interface CreateCommentResult {
  record: CommentRecord;
  postAuthorId: string | null;
  postTitle: string;
  postHotScore: number;
  commentsCount: number;
  parentCommentAuthorId: string | null;
}

interface CommentCursorPayload {
  createdAtMs: number;
  id: string;
}

@Injectable()
export class CommentsRepository {
  constructor(private readonly firebase: FirebaseAdminService) {}

  async postExists(postId: string): Promise<boolean> {
    const snap = await this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .doc(postId)
      .get();
    return snap.exists;
  }

  async createTransactional(params: {
    postId: string;
    authorId: string;
    text: string;
    parentCommentId: string | null;
  }): Promise<CreateCommentResult> {
    const { postId, authorId, text, parentCommentId } = params;
    const db = this.firebase.firestore;
    const postRef = db.collection(POSTS_COLLECTION).doc(postId);
    const commentsCol = postRef.collection(COMMENTS_SUBCOLLECTION);
    const commentRef = commentsCol.doc();
    const parentRef = parentCommentId ? commentsCol.doc(parentCommentId) : null;

    return db.runTransaction(async tx => {
      const postSnap = await tx.get(postRef);
      if (!postSnap.exists) {
        throw new RepositoryError('post_missing');
      }

      let parentRepliesCount = 0;
      let parentCommentAuthorId: string | null = null;
      if (parentRef) {
        const parentSnap = await tx.get(parentRef);
        if (!parentSnap.exists) {
          throw new RepositoryError('parent_comment_missing');
        }
        const parentData = parentSnap.data() ?? {};
        if (parentData.parentCommentId !== null) {
          throw new RepositoryError('reply_too_deep');
        }
        if (parentData.isDeleted === true) {
          throw new RepositoryError('reply_to_deleted_comment');
        }
        parentRepliesCount = this.toCount(parentData.repliesCount);
        parentCommentAuthorId =
          typeof parentData.authorId === 'string' && parentData.authorId
            ? parentData.authorId
            : null;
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
      const postCreatedAtMs = this.toMillis(postData.createdAt);

      const nextCommentsCount = commentsCount + 1;
      const nextHotScore = computeHotScore({
        likesCount,
        commentsCount: nextCommentsCount,
        dislikesCount,
        createdAtMs: postCreatedAtMs,
      });

      const now = Timestamp.now();
      const createdAtMs = now.toMillis();

      tx.set(commentRef, {
        postId,
        authorId,
        text,
        parentCommentId,
        repliesCount: 0,
        isEdited: false,
        isDeleted: false,
        createdAt: now,
        updatedAt: now,
      });

      tx.update(postRef, {
        commentsCount: nextCommentsCount,
        hotScore: nextHotScore,
      });

      if (parentRef) {
        tx.update(parentRef, {
          repliesCount: parentRepliesCount + 1,
        });
      }

      const iso = now.toDate().toISOString();
      return {
        record: {
          id: commentRef.id,
          postId,
          authorId,
          text,
          parentCommentId,
          repliesCount: 0,
          isEdited: false,
          isDeleted: false,
          createdAtMs,
          createdAt: iso,
          updatedAt: iso,
        },
        postAuthorId,
        postTitle,
        postHotScore: nextHotScore,
        commentsCount: nextCommentsCount,
        parentCommentAuthorId,
      };
    });
  }

  async findByPost(params: {
    postId: string;
    parentCommentId: string | null;
    limit: number;
    cursor?: string;
  }): Promise<PaginatedCommentRecords> {
    const { postId, parentCommentId, limit, cursor } = params;

    let query = this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .doc(postId)
      .collection(COMMENTS_SUBCOLLECTION)
      .where('parentCommentId', '==', parentCommentId)
      .orderBy('createdAt', 'asc')
      .orderBy(FieldPath.documentId(), 'asc');

    if (cursor) {
      const parsed = this.decodeCursor(cursor);
      query = query.startAfter(
        Timestamp.fromMillis(parsed.createdAtMs),
        parsed.id,
      );
    }

    const snap = await query.limit(limit + 1).get();
    const hasMore = snap.docs.length > limit;
    const pageDocs = hasMore ? snap.docs.slice(0, limit) : snap.docs;
    const items = pageDocs.map(doc =>
      this.toCommentRecord(doc.id, postId, doc.data()),
    );

    if (!hasMore || items.length === 0) {
      return { items, nextCursor: null };
    }

    const last = items[items.length - 1];
    const payload: CommentCursorPayload = {
      createdAtMs: last.createdAtMs,
      id: last.id,
    };

    return {
      items,
      nextCursor: Buffer.from(JSON.stringify(payload), 'utf8').toString(
        'base64url',
      ),
    };
  }

  async updateOwned(params: {
    postId: string;
    commentId: string;
    authorId: string;
    text: string;
  }): Promise<CommentRecord> {
    const { postId, commentId, authorId, text } = params;
    const db = this.firebase.firestore;
    const commentRef = db
      .collection(POSTS_COLLECTION)
      .doc(postId)
      .collection(COMMENTS_SUBCOLLECTION)
      .doc(commentId);

    return db.runTransaction(async tx => {
      const snap = await tx.get(commentRef);
      if (!snap.exists) {
        throw new RepositoryError('comment_missing');
      }

      const existing = this.toCommentRecord(snap.id, postId, snap.data() ?? {});
      if (existing.authorId !== authorId) {
        throw new RepositoryError('comment_edit_denied');
      }
      if (existing.isDeleted) {
        throw new RepositoryError('edit_deleted_comment');
      }

      const now = Timestamp.now();
      tx.update(commentRef, {
        text,
        isEdited: true,
        updatedAt: now,
      });

      return {
        ...existing,
        text,
        isEdited: true,
        updatedAt: now.toDate().toISOString(),
      };
    });
  }

  async deleteOwnedTransactional(params: {
    postId: string;
    commentId: string;
    authorId: string;
  }) {
    const { postId, commentId, authorId } = params;
    const db = this.firebase.firestore;
    const postRef = db.collection(POSTS_COLLECTION).doc(postId);
    const commentsCol = postRef.collection(COMMENTS_SUBCOLLECTION);
    const commentRef = commentsCol.doc(commentId);

    return db.runTransaction(async tx => {
      const [postSnap, commentSnap] = await Promise.all([
        tx.get(postRef),
        tx.get(commentRef),
      ]);

      if (!postSnap.exists) {
        throw new RepositoryError('post_missing');
      }
      if (!commentSnap.exists) {
        throw new RepositoryError('comment_missing');
      }

      const commentData = commentSnap.data() ?? {};
      const record = this.toCommentRecord(commentSnap.id, postId, commentData);
      if (record.authorId !== authorId) {
        throw new RepositoryError('comment_delete_denied');
      }

      const parentRef = record.parentCommentId
        ? commentsCol.doc(record.parentCommentId)
        : null;
      const parentSnap = parentRef ? await tx.get(parentRef) : null;

      const postData = postSnap.data() ?? {};
      const likesCount = this.toCount(postData.likesCount);
      const dislikesCount = this.toCount(postData.dislikesCount);
      const commentsCount = this.toCount(postData.commentsCount);
      const postCreatedAtMs = this.toMillis(postData.createdAt);

      if (record.isDeleted)
        return {
          changed: false,
          commentsCount,
          hotScore: computeHotScore({
            likesCount,
            commentsCount,
            dislikesCount,
            createdAtMs: postCreatedAtMs,
          }),
        };
      const nextCommentsCount = Math.max(0, commentsCount - 1);
      const nextHotScore = computeHotScore({
        likesCount,
        commentsCount: nextCommentsCount,
        dislikesCount,
        createdAtMs: postCreatedAtMs,
      });

      const now = Timestamp.now();

      if (record.repliesCount > 0) {
        // Soft-delete parent comments that still have replies to preserve thread structure
        tx.update(commentRef, {
          isDeleted: true,
          text: '[deleted]',
          updatedAt: now,
        });
      } else {
        // Hard-delete leaf comments and replies
        tx.delete(commentRef);
        if (parentRef && parentSnap?.exists) {
          const parentData = parentSnap.data() ?? {};
          const nextParentReplies = Math.max(
            0,
            this.toCount(parentData.repliesCount) - 1,
          );
          if (parentData.isDeleted === true && nextParentReplies === 0) {
            tx.delete(parentRef);
          } else {
            tx.update(parentRef, {
              repliesCount: nextParentReplies,
            });
          }
        }
      }

      tx.update(postRef, {
        commentsCount: nextCommentsCount,
        hotScore: nextHotScore,
      });
      return {
        changed: true,
        commentsCount: nextCommentsCount,
        hotScore: nextHotScore,
      };
    });
  }

  async findAuthorsByUids(
    uids: string[],
  ): Promise<Map<string, PostAuthorSummary>> {
    const uniqueUids = [...new Set(uids.filter(Boolean))];
    const map = new Map<string, PostAuthorSummary>();
    if (uniqueUids.length === 0) {
      return map;
    }

    const refs = uniqueUids.map(uid =>
      this.firebase.firestore.collection(USERS_COLLECTION).doc(uid),
    );
    const snaps = await this.firebase.firestore.getAll(...refs);

    for (const snap of snaps) {
      if (!snap.exists) {
        continue;
      }
      const data = snap.data() ?? {};
      map.set(snap.id, {
        uid: snap.id,
        displayName:
          typeof data.displayName === 'string' && data.displayName.trim()
            ? data.displayName
            : 'Chirp user',
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
      });
    }

    return map;
  }

  private decodeCursor(raw: string): CommentCursorPayload {
    try {
      const parsed = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
      if (
        typeof parsed.createdAtMs === 'number' &&
        Number.isSafeInteger(parsed.createdAtMs) &&
        parsed.createdAtMs >= 0 &&
        parsed.createdAtMs <= 253_402_300_799_999 &&
        isValidDocumentId(parsed.id)
      ) {
        Timestamp.fromMillis(parsed.createdAtMs);
        return { createdAtMs: parsed.createdAtMs, id: parsed.id };
      }
    } catch {
      // Reject invalid cursor payloads below.
    }
    throw new RepositoryError('invalid_cursor');
  }

  private toCommentRecord(
    id: string,
    postId: string,
    data: DocumentData,
  ): CommentRecord {
    const createdAtMs = this.toMillis(data.createdAt);
    const updatedAtMs = this.toMillis(data.updatedAt, createdAtMs);

    return {
      id,
      postId: typeof data.postId === 'string' ? data.postId : postId,
      authorId: typeof data.authorId === 'string' ? data.authorId : '',
      text: typeof data.text === 'string' ? data.text : '',
      parentCommentId:
        typeof data.parentCommentId === 'string' ? data.parentCommentId : null,
      repliesCount: this.toCount(data.repliesCount),
      isEdited: data.isEdited === true,
      isDeleted: data.isDeleted === true,
      createdAtMs,
      createdAt: new Date(createdAtMs).toISOString(),
      updatedAt: new Date(updatedAtMs).toISOString(),
    };
  }

  private toCount(value: unknown): number {
    return typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.floor(value))
      : 0;
  }

  private toMillis(value: unknown, fallback = Date.now()): number {
    if (value instanceof Timestamp) {
      return value.toMillis();
    }
    if (typeof value === 'string') {
      const parsed = Date.parse(value);
      return Number.isNaN(parsed) ? fallback : parsed;
    }
    return fallback;
  }
}
