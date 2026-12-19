import { Controller, Get, Param, Query } from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator.js';
import {
  type ListUserPostsQuery,
  listUserPostsQuerySchema,
  type PaginatedPostsResponse,
} from './dto/post.schemas.js';
import { PostsService } from './posts.service.js';

@Controller('users')
export class UserPostsController {
  constructor(private readonly postsService: PostsService) {}

  @Get(':uid/posts')
  @Public()
  listUserPosts(
    @Param('uid') uid: string,
    @Query({ schema: listUserPostsQuerySchema }) query: ListUserPostsQuery,
  ): Promise<PaginatedPostsResponse> {
    return this.postsService.listUserPosts(uid, query);
  }
}
