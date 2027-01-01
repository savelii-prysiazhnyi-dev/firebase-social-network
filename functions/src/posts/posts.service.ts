import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import { assertTrustedStoragePhotoUrl } from '../common/utils/storage-url.util.js';
import { firebaseConfig } from '../config/firebase.config.js';
import type {
  CreatePostInput,
  ListPostsQuery,
  ListUserPostsQuery,
  PaginatedPostsResponse,
  PostAuthorSummary,
  PostReactionType,
  PostResponse,
  UpdatePostInput,
} from './dto/post.schemas.js';
import { computeHotScore } from './utils/hot-score.util.js';
import {
  type PostRecord,
  PostsRepository,
  type UpdatePostRecord,
} from './posts.repository.js';
import { buildSearchTokens } from './utils/search-tokens.util.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AlgoliaService } from '../search/algolia.service.js';

const POST_FILE_SEGMENT_REGEX =
  /^[a-zA-Z0-9_-]{1,120}\.(jpg|jpeg|png|webp|gif)$/;

@Injectable()
export class PostsService {
  constructor(
    private readonly postsRepository: PostsRepository,
    private readonly realtimeService: RealtimeService,
    private readonly algoliaService: AlgoliaService,
    @Inject(firebaseConfig.KEY)
    private readonly fbConfig: ConfigType<typeof firebaseConfig>,
  ) {}

  async createPost(
    user: AuthenticatedUser,
    input: CreatePostInput,
  ): Promise<PostResponse> {
    const postId = input.id ?? this.postsRepository.generateId();

    const photoURL = input.photoURL ?? null;
    const photoStoragePath =
      photoURL === null ? null : (input.photoStoragePath ?? null);

    if (photoStoragePath !== null) {
      this.assertValidPostStoragePath(user.uid, postId, photoStoragePath);
    }
    if (photoURL !== null) {
      assertTrustedStoragePhotoUrl(photoURL, {
        expectedBucket: this.fbConfig.storageBucket,
        expectedStoragePath: photoStoragePath,
        allowGoogleAvatar: false,
      });
    }

    const createdAtMs = Date.now();
    const hotScore = computeHotScore({
      likesCount: 0,
      commentsCount: 0,
      dislikesCount: 0,
      createdAtMs,
    });

    const record = await this.postsRepository.create(postId, {
      authorId: user.uid,
      title: input.title,
      text: input.text,
      photoURL,
      photoStoragePath,
      likesCount: 0,
      dislikesCount: 0,
      commentsCount: 0,
      hotScore,
      searchTokens: buildSearchTokens(input.title, input.text),
      createdAtMs,
    });

    await Promise.all([
      this.realtimeService.publishNewPostSignal(user.uid),
      this.algoliaService.upsertPost({
        objectID: record.id,
        authorId: record.authorId,
        title: record.title,
        text: record.text,
        hotScore: record.hotScore,
        createdAtMs: record.createdAtMs,
      }),
    ]);

    const authors = await this.postsRepository.findAuthorsByUids([user.uid]);
    const author = authors.get(user.uid) ?? {
      uid: user.uid,
      displayName: user.displayName || 'Chirp user',
      photoURL: user.photoURL,
    };

    return this.toResponse(record, author, null);
  }

  async listFeed(
    query: ListPostsQuery,
    currentUser?: AuthenticatedUser,
  ): Promise<PaginatedPostsResponse> {
    const trimmedQuery = query.q?.trim();
    const searchSort = query.searchSort ?? 'relevant';
    const continuingSearch =
      trimmedQuery &&
      query.cursor &&
      this.algoliaService.isAlgoliaCursor(query.cursor, searchSort);
    if (continuingSearch && !this.algoliaService.isEnabled())
      throw new ServiceUnavailableException(
        'Search service temporarily unavailable, please retry',
      );
    if (
      trimmedQuery &&
      (!query.cursor || continuingSearch) &&
      this.algoliaService.isEnabled()
    ) {
      const algoliaPage = await this.algoliaService.searchPosts({
        query: trimmedQuery,
        sort: searchSort,
        limit: query.limit,
        cursor: query.cursor,
      });
      if (algoliaPage !== null) {
        const records = await this.postsRepository.findByIds(
          algoliaPage.postIds,
        );
        return this.hydratePage(
          records,
          algoliaPage.nextCursor,
          currentUser?.uid,
        );
      }
      if (continuingSearch) {
        throw new ServiceUnavailableException(
          'Search service temporarily unavailable, please retry',
        );
      }
    }

    const page = await this.postsRepository.findFeed({
      sort:
        trimmedQuery && query.searchSort
          ? searchSort === 'latest'
            ? 'latest'
            : 'hot'
          : query.sort,
      limit: query.limit,
      cursor: query.cursor,
      q: query.q,
    });
    return this.hydratePage(page.items, page.nextCursor, currentUser?.uid);
  }

  async listMyPosts(
    user: AuthenticatedUser,
    query: ListUserPostsQuery,
  ): Promise<PaginatedPostsResponse> {
    const page = await this.postsRepository.findByAuthor({
      authorId: user.uid,
      limit: query.limit,
      cursor: query.cursor,
    });
    return this.hydratePage(page.items, page.nextCursor, user.uid);
  }

  async listUserPosts(
    uid: string,
    query: ListUserPostsQuery,
    currentUser?: AuthenticatedUser,
  ): Promise<PaginatedPostsResponse> {
    const page = await this.postsRepository.findByAuthor({
      authorId: uid,
      limit: query.limit,
      cursor: query.cursor,
    });
    return this.hydratePage(page.items, page.nextCursor, currentUser?.uid);
  }

  async getPostById(
    postId: string,
    currentUser?: AuthenticatedUser,
  ): Promise<PostResponse> {
    const record = await this.postsRepository.findById(postId);
    if (!record) {
      throw new NotFoundException('Post not found');
    }

    const [authors, reactions] = await Promise.all([
      this.postsRepository.findAuthorsByUids([record.authorId]),
      currentUser?.uid
        ? this.postsRepository.findUserReactionsForPosts(
            [record.id],
            currentUser.uid,
          )
        : Promise.resolve(new Map<string, PostReactionType>()),
    ]);
    return this.toResponse(
      record,
      authors.get(record.authorId) ?? this.fallbackAuthor(record.authorId),
      reactions.get(record.id) ?? null,
    );
  }

  async updatePost(
    user: AuthenticatedUser,
    postId: string,
    input: UpdatePostInput,
  ): Promise<PostResponse> {
    const existing = await this.postsRepository.findById(postId);
    if (!existing) {
      throw new NotFoundException('Post not found');
    }
    if (existing.authorId !== user.uid) {
      throw new ForbiddenException('You can only edit your own posts');
    }

    if (
      input.photoStoragePath !== undefined &&
      input.photoStoragePath !== null
    ) {
      this.assertValidPostStoragePath(user.uid, postId, input.photoStoragePath);
    }
    if (typeof input.photoURL === 'string') {
      assertTrustedStoragePhotoUrl(input.photoURL, {
        expectedBucket: this.fbConfig.storageBucket,
        expectedStoragePath:
          typeof input.photoStoragePath === 'string'
            ? input.photoStoragePath
            : null,
        allowGoogleAvatar: false,
      });
    }

    const patch: UpdatePostRecord = {};
    if (input.title !== undefined) {
      patch.title = input.title;
    }
    if (input.text !== undefined) {
      patch.text = input.text;
    }
    if (input.title !== undefined || input.text !== undefined) {
      patch.searchTokens = buildSearchTokens(
        input.title ?? existing.title,
        input.text ?? existing.text,
      );
    }
    if (input.photoURL !== undefined) {
      patch.photoURL = input.photoURL;
      if (input.photoURL === null) {
        patch.photoStoragePath = null;
      }
    }
    if (input.photoStoragePath !== undefined) {
      patch.photoStoragePath = input.photoStoragePath;
    }

    const updated =
      Object.keys(patch).length > 0
        ? await this.postsRepository.update(postId, patch)
        : existing;

    if (input.title !== undefined || input.text !== undefined) {
      await this.algoliaService.upsertPost({
        objectID: updated.id,
        authorId: updated.authorId,
        title: updated.title,
        text: updated.text,
        hotScore: updated.hotScore,
        createdAtMs: updated.createdAtMs,
      });
    }

    const oldPath = existing.photoStoragePath;
    const newPath = updated.photoStoragePath;
    if (oldPath && oldPath !== newPath) {
      await this.postsRepository.deleteStorageObject(oldPath);
    }

    const [authors, reactions] = await Promise.all([
      this.postsRepository.findAuthorsByUids([updated.authorId]),
      this.postsRepository.findUserReactionsForPosts([updated.id], user.uid),
    ]);
    return this.toResponse(
      updated,
      authors.get(updated.authorId) ?? this.fallbackAuthor(updated.authorId),
      reactions.get(updated.id) ?? null,
    );
  }

  async deletePost(user: AuthenticatedUser, postId: string): Promise<void> {
    const existing = await this.postsRepository.findById(postId);
    if (!existing) {
      throw new NotFoundException('Post not found');
    }
    if (existing.authorId !== user.uid) {
      throw new ForbiddenException('You can only delete your own posts');
    }

    await this.postsRepository.deletePostCascade(
      postId,
      existing.photoStoragePath,
    );
    await Promise.all([
      this.algoliaService.deletePost(postId),
      this.realtimeService.cleanupPostRealtimeData(postId),
    ]);
  }

  private async hydratePage(
    records: PostRecord[],
    nextCursor: string | null,
    currentUid?: string,
  ): Promise<PaginatedPostsResponse> {
    const [authors, reactions] = await Promise.all([
      this.postsRepository.findAuthorsByUids(records.map(r => r.authorId)),
      currentUid
        ? this.postsRepository.findUserReactionsForPosts(
            records.map(r => r.id),
            currentUid,
          )
        : Promise.resolve(new Map<string, PostReactionType>()),
    ]);
    return {
      items: records.map(record =>
        this.toResponse(
          record,
          authors.get(record.authorId) ?? this.fallbackAuthor(record.authorId),
          reactions.get(record.id) ?? null,
        ),
      ),
      nextCursor,
    };
  }

  private toResponse(
    record: PostRecord,
    author: PostAuthorSummary,
    myReaction: PostReactionType | null,
  ): PostResponse {
    return {
      id: record.id,
      authorId: record.authorId,
      author,
      title: record.title,
      text: record.text,
      photoURL: record.photoURL,
      photoStoragePath: record.photoStoragePath,
      likesCount: record.likesCount,
      dislikesCount: record.dislikesCount,
      commentsCount: record.commentsCount,
      hotScore: record.hotScore,
      myReaction,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private fallbackAuthor(uid: string): PostAuthorSummary {
    return {
      uid,
      displayName: 'Chirp user',
      photoURL: null,
    };
  }

  private assertValidPostStoragePath(
    uid: string,
    postId: string,
    path: string,
  ): void {
    const prefix = `posts/${uid}/${postId}/`;
    if (!path.startsWith(prefix)) {
      throw new BadRequestException(
        'photoStoragePath must belong to the current user post directory',
      );
    }
    const fileName = path.slice(prefix.length);
    if (
      !fileName ||
      fileName === '.' ||
      fileName.length > 128 ||
      fileName.includes('/') ||
      fileName.includes('..') ||
      !POST_FILE_SEGMENT_REGEX.test(fileName)
    ) {
      throw new BadRequestException('Invalid post photo storage file name');
    }
  }
}
