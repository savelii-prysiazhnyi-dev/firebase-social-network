import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { DocumentIdPipe } from '../common/pipes/document-id.pipe.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import {
  type ListNotificationsQuery,
  listNotificationsQuerySchema,
  type PaginatedNotificationsResponse,
} from './dto/notification.schemas.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List current user notifications (newest first)' })
  @ApiOkResponse({ description: 'Paginated notifications list' })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listNotificationsQuerySchema })
    query: ListNotificationsQuery,
  ): Promise<PaginatedNotificationsResponse> {
    return this.notificationsService.listNotifications(user.uid, query);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all current user notifications as read' })
  @ApiOkResponse({
    description: 'All notifications marked read and unread counter reset',
    schema: {
      type: 'object',
      properties: {
        unreadCount: { type: 'number', example: 0 },
      },
    },
  })
  markAllRead(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ unreadCount: number }> {
    return this.notificationsService.markAllRead(user.uid);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a single notification as read' })
  @ApiOkResponse({
    description: 'Notification marked as read',
    schema: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        read: { type: 'boolean', example: true },
      },
    },
  })
  markOneRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', DocumentIdPipe) id: string,
  ): Promise<{ id: string; read: true }> {
    return this.notificationsService.markOneRead(user.uid, id);
  }
}
