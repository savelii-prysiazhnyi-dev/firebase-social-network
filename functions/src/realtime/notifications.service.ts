import { Injectable, Logger } from '@nestjs/common';
import type {
  ListNotificationsQuery,
  NotificationActorSummary,
  NotificationResponse,
  PaginatedNotificationsResponse,
} from './dto/notification.schemas.js';
import {
  type CreateNotificationRecord,
  type NotificationRecord,
  NotificationsRepository,
} from './notifications.repository.js';
import { RealtimeService } from './realtime.service.js';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly notificationsRepository: NotificationsRepository,
    private readonly realtimeService: RealtimeService,
  ) {}

  async notify(params: CreateNotificationRecord): Promise<void> {
    if (!params.recipientUid || params.recipientUid === params.actorId) {
      return;
    }

    try {
      await this.notificationsRepository.create(params);
    } catch (err) {
      this.logger.warn(
        `Failed to persist notification for ${params.recipientUid}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    await this.realtimeService.incrementUnreadNotifications(
      params.recipientUid,
    );
  }

  async listNotifications(
    uid: string,
    query: ListNotificationsQuery,
  ): Promise<PaginatedNotificationsResponse> {
    const page = await this.notificationsRepository.findByUser(uid, {
      limit: query.limit,
      cursor: query.cursor,
    });

    const actors = await this.notificationsRepository.findActorsByUids(
      page.items.map(item => item.actorId),
    );

    return {
      items: page.items.map(record =>
        this.toResponse(
          record,
          actors.get(record.actorId) ?? this.fallbackActor(record.actorId),
        ),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async markAllRead(uid: string): Promise<{ unreadCount: number }> {
    await this.notificationsRepository.markAllRead(uid);
    await this.realtimeService.markNotificationsRead(uid);
    return { unreadCount: 0 };
  }

  async markOneRead(
    uid: string,
    notificationId: string,
  ): Promise<{ id: string; read: true }> {
    const transitioned = await this.notificationsRepository.markOneRead(
      uid,
      notificationId,
    );
    if (transitioned) {
      await this.realtimeService.decrementUnreadNotifications(uid);
    }
    return { id: notificationId, read: true };
  }

  private toResponse(
    record: NotificationRecord,
    actor: NotificationActorSummary,
  ): NotificationResponse {
    return {
      id: record.id,
      type: record.type,
      actor,
      postId: record.postId,
      postTitle: record.postTitle,
      commentId: record.commentId,
      commentPreview: record.commentPreview,
      read: record.read,
      createdAt: record.createdAt,
    };
  }

  private fallbackActor(uid: string): NotificationActorSummary {
    return {
      uid,
      displayName: 'Deleted user',
      photoURL: null,
    };
  }
}
