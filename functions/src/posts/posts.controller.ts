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
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { DocumentIdPipe } from '../common/pipes/document-id.pipe.js';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import {
  type CreatePostInput,
  createPostSchema,
  type ListPostsQuery,
  listPostsQuerySchema,
  type ListUserPostsQuery,
  listUserPostsQuerySchema,
  type PaginatedPostsResponse,
  type PostResponse,
  type UpdatePostInput,
  updatePostSchema,
} from './dto/post.schemas.js';
import { searchSorts } from '../search/search-index.js';
import { PostsService } from './posts.service.js';

@ApiTags('Posts')
@ApiBearerAuth()
@Controller('posts')
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  createPost(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createPostSchema }) body: CreatePostInput,
  ): Promise<PostResponse> {
    return this.postsService.createPost(user, body);
  }

  @Get()
  @Public()
  @ApiQuery({ name: 'q', required: false, type: String })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['hot', 'latest'],
    description: 'Feed order and legacy Firestore fallback order',
  })
  @ApiQuery({
    name: 'searchSort',
    required: false,
    enum: [...searchSorts],
    description:
      'Search only. Defaults to relevance on Algolia. Firestore orders relevant matches by hot score.',
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  listFeed(
    @Query({ schema: listPostsQuerySchema }) query: ListPostsQuery,
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
  ): Promise<PaginatedPostsResponse> {
    return this.postsService.listFeed(query, user);
  }

  @Get('me')
  listMyPosts(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listUserPostsQuerySchema }) query: ListUserPostsQuery,
  ): Promise<PaginatedPostsResponse> {
    return this.postsService.listMyPosts(user, query);
  }

  @Get(':id')
  @Public()
  getPost(
    @Param('id', DocumentIdPipe) id: string,
    @CurrentUser({ optional: true }) user: AuthenticatedUser | undefined,
  ): Promise<PostResponse> {
    return this.postsService.getPostById(id, user);
  }

  @Patch(':id')
  updatePost(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', DocumentIdPipe) id: string,
    @Body({ schema: updatePostSchema }) body: UpdatePostInput,
  ): Promise<PostResponse> {
    return this.postsService.updatePost(user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deletePost(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', DocumentIdPipe) id: string,
  ): Promise<void> {
    return this.postsService.deletePost(user, id);
  }
}
