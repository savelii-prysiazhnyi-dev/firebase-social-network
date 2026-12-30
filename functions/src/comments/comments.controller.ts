import type { CreatedComment, DeletedComment } from './dto/comment.schemas.js';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiBearerAuth,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { DocumentIdPipe } from '../common/pipes/document-id.pipe.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import { CommentsService } from './comments.service.js';
import {
  type CommentResponse,
  type CreateCommentInput,
  createCommentSchema,
  type ListCommentsQuery,
  listCommentsQuerySchema,
  type PaginatedCommentsResponse,
  type UpdateCommentInput,
  updateCommentSchema,
} from './dto/comment.schemas.js';

@ApiTags('Comments')
@ApiBearerAuth()
@Controller('posts/:postId/comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get()
  @Public()
  listComments(
    @Param('postId', DocumentIdPipe) postId: string,
    @Query({ schema: listCommentsQuerySchema }) query: ListCommentsQuery,
  ): Promise<PaginatedCommentsResponse> {
    return this.commentsService.listComments(postId, query);
  }

  @Post()
  @ApiCreatedResponse({
    description:
      'Created comment with postStats containing commentsCount and hotScore',
  })
  @HttpCode(HttpStatus.CREATED)
  createComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', DocumentIdPipe) postId: string,
    @Body({ schema: createCommentSchema }) body: CreateCommentInput,
  ): Promise<CreatedComment> {
    return this.commentsService.createComment(user, postId, body);
  }

  @Patch(':commentId')
  updateComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', DocumentIdPipe) postId: string,
    @Param('commentId', DocumentIdPipe) commentId: string,
    @Body({ schema: updateCommentSchema }) body: UpdateCommentInput,
  ): Promise<CommentResponse> {
    return this.commentsService.updateComment(user, postId, commentId, body);
  }

  @Delete(':commentId')
  @ApiOkResponse({ description: 'Returns postId, commentsCount and hotScore' })
  @HttpCode(HttpStatus.OK)
  deleteComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('postId', DocumentIdPipe) postId: string,
    @Param('commentId', DocumentIdPipe) commentId: string,
  ): Promise<DeletedComment> {
    return this.commentsService.deleteComment(user, postId, commentId);
  }
}
