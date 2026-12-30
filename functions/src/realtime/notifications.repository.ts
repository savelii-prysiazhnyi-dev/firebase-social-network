import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  type DocumentData,
  type DocumentSnapshot,
  FieldPath,
  Timestamp,
} from 'firebase-admin/firestore';
import { RepositoryError } from '../common/errors/repository-error.js';
import { isValidDocumentId } from '../common/pipes/document-id.pipe.js';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import type {
  NotificationActorSummary,
  NotificationType,
} from './dto/notification.schemas.js';

const REACTION_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const USERS_COLLECTION = 'users';
const NOTIFICATIONS_SUBCOLLECTION = 'notifications';
const MARK_READ_BATCH_LIMIT = 200;

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  actorId: string;
  postId: string;
  postTitle: string;
  commentId: string | null;
  commentPreview: string | null;
  read: boolean;
  createdAtMs: number;
  createdAt: string;
}

export interface CreateNotificationRecord {
  recipientUid: string;
  type: NotificationType;
  actorId: string;
  postId: string;
  postTitle: string;
  commentId?: string | null;
  commentPreview?: string | null;
}

export interface PaginatedNotificationRecords {
  items: NotificationRecord[];
  nextCursor: string | null;
}

interface NotificationCursorPayload {
  createdAtMs: number;
  id: string;
}

@Injectable()
export class NotificationsRepository {
  constructor(private readonly firebase: FirebaseAdminService) {}

  // True only when the caller should increment the unread badge.
  async create(params: CreateNotificationRecord): Promise<boolean> {
    const { actorId, postId, type, recipientUid } = params;
    const db = this.firebase.firestore;
    const notifications = db
      .collection(USERS_COLLECTION)
      .doc(recipientUid)
      .collection(NOTIFICATIONS_SUBCOLLECTION);
    const record = {
      type,
      actorId,
      postId,
      postTitle: this.truncate(params.postTitle, 120),
      commentId: params.commentId ?? null,
      commentPreview: params.commentPreview
        ? this.truncate(params.commentPreview, 160)
        : null,
      read: false,
      createdAt: Timestamp.now(),
    };
    if (type !== 'like' && type !== 'dislike') {
      await notifications.add(record);
      return true;
    }
    const key = createHash('sha256')
      .update(JSON.stringify([postId, actorId]))
      .digest('hex');
    const ref = notifications.doc('reaction_' + key);
    const post = db.collection('posts').doc(postId);
    const reaction = post.collection('reactions').doc(actorId);
    return db.runTransaction(async tx => {
      const [current, existing, source] = await tx.getAll(reaction, ref, post);
      if (
        current.get('type') !== type ||
        source.get('authorId') !== recipientUid
      )
        return false;
      if (existing.exists) {
        const prior = this.toRecord(existing);
        if (
          !prior.read ||
          record.createdAt.toMillis() - prior.createdAtMs < REACTION_COOLDOWN_MS
        ) {
          if (prior.type !== type) tx.update(ref, { type });
          return false;
        }
      }
      tx.set(ref, record);
      return true;
    });
  }

  async findByUser(
    uid: string,
    params: { limit: number; cursor?: string },
  ): Promise<PaginatedNotificationRecords> {
    const db = this.firebase.firestore;
    let query = db
      .collection(USERS_COLLECTION)
      .doc(uid)
      .collection(NOTIFICATIONS_SUBCOLLECTION)
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc');

    if (params.cursor) {
      const parsed = this.decodeCursor(params.cursor);
      query = query.startAfter(
        Timestamp.fromMillis(parsed.createdAtMs),
        parsed.id,
      );
    }

    const snap = await query.limit(params.limit + 1).get();
    const hasMore = snap.docs.length > params.limit;
    const pageDocs = hasMore ? snap.docs.slice(0, params.limit) : snap.docs;

    const items = pageDocs.map(doc => this.toRecord(doc));
    const last = items[items.length - 1];
    const nextCursor =
      hasMore && last
        ? this.encodeCursor({ createdAtMs: last.createdAtMs, id: last.id })
        : null;

    return { items, nextCursor };
  }

  async markAllRead(uid: string): Promise<number> {
    const db = this.firebase.firestore;
    const col = db
      .collection(USERS_COLLECTION)
      .doc(uid)
      .collection(NOTIFICATIONS_SUBCOLLECTION);

    let updatedCount = 0;

    for (;;) {
      const snap = await col
        .where('read', '==', false)
        .limit(MARK_READ_BATCH_LIMIT)
        .get();

      if (snap.empty) {
        return updatedCount;
      }

      const batch = db.batch();
      for (const doc of snap.docs) {
        batch.update(doc.ref, { read: true });
      }
      await batch.commit();
      updatedCount += snap.size;

      if (snap.size < MARK_READ_BATCH_LIMIT) {
        return updatedCount;
      }
    }
  }

  async markOneRead(uid: string, notificationId: string): Promise<boolean> {
    const db = this.firebase.firestore;
    const ref = db
      .collection(USERS_COLLECTION)
      .doc(uid)
      .collection(NOTIFICATIONS_SUBCOLLECTION)
      .doc(notificationId);

    return db.runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return false;
      }
      if (snap.data()?.read === true) {
        return false;
      }
      tx.update(ref, { read: true });
      return true;
    });
  }

  async findActorsByUids(
    uids: string[],
  ): Promise<Map<string, NotificationActorSummary>> {
    const unique = [...new Set(uids.filter(Boolean))];
    const map = new Map<string, NotificationActorSummary>();
    if (unique.length === 0) {
      return map;
    }

    const db = this.firebase.firestore;
    const refs = unique.map(uid => db.collection(USERS_COLLECTION).doc(uid));
    const snaps = await db.getAll(...refs);

    for (const snap of snaps) {
      if (!snap.exists) {
        continue;
      }
      const data = snap.data() ?? {};
      const displayName =
        typeof data.displayName === 'string' && data.displayName.trim()
          ? data.displayName.trim()
          : 'Chirp user';
      const photoURL =
        typeof data.photoURL === 'string' && data.photoURL
          ? data.photoURL
          : null;
      map.set(snap.id, {
        uid: snap.id,
        displayName,
        photoURL,
      });
    }

    return map;
  }

  private toRecord(doc: DocumentSnapshot<DocumentData>): NotificationRecord {
    const data = doc.data() ?? {};
    const createdAtMs = this.toMillis(data.createdAt);
    const rawType: unknown = data.type;
    const type: NotificationType =
      rawType === 'like' ||
      rawType === 'dislike' ||
      rawType === 'comment' ||
      rawType === 'reply'
        ? rawType
        : 'comment';

    return {
      id: doc.id,
      type,
      actorId: typeof data.actorId === 'string' ? data.actorId : '',
      postId: typeof data.postId === 'string' ? data.postId : '',
      postTitle: typeof data.postTitle === 'string' ? data.postTitle : '',
      commentId: typeof data.commentId === 'string' ? data.commentId : null,
      commentPreview:
        typeof data.commentPreview === 'string' ? data.commentPreview : null,
      read: data.read === true,
      createdAtMs,
      createdAt: new Date(createdAtMs).toISOString(),
    };
  }

  private encodeCursor(payload: NotificationCursorPayload): string {
    return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  }

  private decodeCursor(raw: string): NotificationCursorPayload {
    try {
      const parsed = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
      if (
        typeof parsed.createdAtMs === 'number' &&
        Number.isFinite(parsed.createdAtMs) &&
        typeof parsed.id === 'string' &&
        isValidDocumentId(parsed.id)
      ) {
        return { createdAtMs: parsed.createdAtMs, id: parsed.id };
      }
    } catch {
      // Reject invalid cursor payloads below.
    }
    throw new RepositoryError('invalid_cursor');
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

  private truncate(value: string, maxLength: number): string {
    const trimmed = value.trim();
    if (trimmed.length <= maxLength) {
      return trimmed;
    }
    return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
  }
}
