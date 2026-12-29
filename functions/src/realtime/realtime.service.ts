import { Injectable, Logger } from '@nestjs/common';
import { ServerValue } from 'firebase-admin/database';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';

@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);

  constructor(private readonly firebase: FirebaseAdminService) {}

  async publishNewPostSignal(authorId: string): Promise<void> {
    const db = this.firebase.database;
    if (!db) {
      return;
    }

    try {
      await db.ref('feed').set({
        latestPostAt: ServerValue.TIMESTAMP,
        latestPostAuthorId: authorId,
      });
    } catch (err) {
      this.logFailure('publishNewPostSignal', err);
    }
  }

  async incrementUnreadNotifications(recipientUid: string): Promise<void> {
    const db = this.firebase.database;
    if (!db || !recipientUid) {
      return;
    }

    try {
      await db.ref(`notifications/${recipientUid}`).update({
        unreadCount: ServerValue.increment(1),
        lastEventAt: ServerValue.TIMESTAMP,
      });
    } catch (err) {
      this.logFailure('incrementUnreadNotifications', err);
    }
  }

  async decrementUnreadNotifications(uid: string): Promise<void> {
    const db = this.firebase.database;
    if (!db || !uid) {
      return;
    }

    try {
      await db
        .ref(`notifications/${uid}/unreadCount`)
        .transaction((current: unknown) => {
          const n =
            typeof current === 'number' && Number.isFinite(current)
              ? Math.floor(current)
              : 0;
          return Math.max(0, n - 1);
        });
    } catch (err) {
      this.logFailure('decrementUnreadNotifications', err);
    }
  }

  async markNotificationsRead(uid: string): Promise<void> {
    const db = this.firebase.database;
    if (!db || !uid) {
      return;
    }

    try {
      await db.ref(`notifications/${uid}`).transaction(() => ({
        unreadCount: 0,
        lastEventAt: ServerValue.TIMESTAMP,
      }));
    } catch (err) {
      this.logFailure('markNotificationsRead', err);
    }
  }

  async cleanupPostRealtimeData(postId: string): Promise<void> {
    const db = this.firebase.database;
    if (!db || !postId) {
      return;
    }

    try {
      await db.ref(`typing/${postId}`).remove();
    } catch (err) {
      this.logFailure('cleanupPostRealtimeData', err);
    }
  }

  async setDeletionMarker(uid: string, active: boolean): Promise<void> {
    const db = this.firebase.database;
    if (!db) return;
    await db.ref(`deletingUsers/${uid}`).set(active ? true : null);
  }

  async cleanupUserRealtimeData(uid: string): Promise<void> {
    const db = this.firebase.database;
    if (!db || !uid) {
      return;
    }

    await Promise.all([
      db.ref(`status/${uid}`).remove(),
      db.ref(`notifications/${uid}`).remove(),
    ]);
  }

  async removeTypingPage(
    uid: string,
    cursor?: string | null,
  ): Promise<string | null> {
    const db = this.firebase.database;
    if (!db) return null;
    const typing = db.ref('typing');
    const query = typing.orderByKey();
    const page = await (cursor ? query.startAfter(cursor) : query)
      .limitToFirst(50)
      .get();
    const changes: Record<string, null> = {};
    let last: string | null = null;
    page.forEach(post => {
      last = post.key;
      if (post.hasChild(uid)) changes[`${post.key}/${uid}`] = null;
    });
    if (Object.keys(changes).length) await typing.update(changes);
    return page.numChildren() === 50 ? last : null;
  }

  private logFailure(operation: string, err: unknown): void {
    this.logger.warn(
      `Realtime DB ${operation} failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
