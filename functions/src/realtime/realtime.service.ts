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

  async cleanupUserRealtimeData(uid: string): Promise<void> {
    const db = this.firebase.database;
    if (!db || !uid) {
      return;
    }

    const results = await Promise.allSettled([
      db.ref(`status/${uid}`).remove(),
      db.ref(`notifications/${uid}`).remove(),
    ]);

    for (const result of results) {
      if (result.status === 'rejected') {
        this.logFailure('cleanupUserRealtimeData', result.reason);
      }
    }
  }

  private logFailure(operation: string, err: unknown): void {
    this.logger.warn(
      `Realtime DB ${operation} failed: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}
