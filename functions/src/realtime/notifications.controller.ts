import { Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import { RealtimeService } from './realtime.service.js';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly realtimeService: RealtimeService) {}

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark current user notifications as read' })
  @ApiOkResponse({
    description: 'Unread notifications counter reset to zero',
    schema: {
      type: 'object',
      properties: {
        unreadCount: { type: 'number', example: 0 },
      },
    },
  })
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ unreadCount: number }> {
    await this.realtimeService.markNotificationsRead(user.uid);
    return { unreadCount: 0 };
  }
}
