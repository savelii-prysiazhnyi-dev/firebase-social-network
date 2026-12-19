import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { DocumentIdPipe } from '../common/pipes/document-id.pipe.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import {
  type ListUserPostsQuery,
  listUserPostsQuerySchema,
  type PaginatedPostsResponse,
} from './dto/post.schemas.js';
import { PostsService } from './posts.service.js';

@ApiTags('Posts')
@ApiBearerAuth()
@Controller('users')
export class UserPostsController {
  constructor(private readonly postsService: PostsService) {}

  @Get(':uid/posts')
  @Public()
  listUserPosts(
    @Param('uid', DocumentIdPipe) uid: string,
    @Query({ schema: listUserPostsQuerySchema }) query: ListUserPostsQuery,
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
  ): Promise<PaginatedPostsResponse> {
    return this.postsService.listUserPosts(uid, query, user);
  }
}
