import type { CreatedComment, DeletedComment } from './dto/comment.schemas.js';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../common/types/authenticated-user.type.js';
import type { PostAuthorSummary } from '../posts/dto/post.schemas.js';
import { NotificationsService } from '../realtime/notifications.service.js';
import { AlgoliaService } from '../search/algolia.service.js';
import {
  type CommentRecord,
  CommentsRepository,
} from './comments.repository.js';
import type {
  CommentResponse,
  CreateCommentInput,
  ListCommentsQuery,
  PaginatedCommentsResponse,
  UpdateCommentInput,
} from './dto/comment.schemas.js';

@Injectable()
export class CommentsService {
  constructor(
    private readonly commentsRepository: CommentsRepository,
    private readonly notificationsService: NotificationsService,
    private readonly algoliaService: AlgoliaService,
  ) {}

  async listComments(
    postId: string,
    query: ListCommentsQuery,
  ): Promise<PaginatedCommentsResponse> {
    const exists = await this.commentsRepository.postExists(postId);
    if (!exists) {
      throw new NotFoundException('Post not found');
    }

    const page = await this.commentsRepository.findByPost({
      postId,
      parentCommentId: query.parentCommentId ?? null,
      limit: query.limit,
      cursor: query.cursor,
    });

    const activeAuthorIds = page.items
      .filter(item => !item.isDeleted)
      .map(item => item.authorId);
    const authors =
      await this.commentsRepository.findAuthorsByUids(activeAuthorIds);

    return {
      items: page.items.map(record =>
        this.toResponse(
          record,
          record.isDeleted
            ? null
            : (authors.get(record.authorId) ??
                this.fallbackAuthor(record.authorId)),
        ),
      ),
      nextCursor: page.nextCursor,
    };
  }

  async createComment(
    user: AuthenticatedUser,
    postId: string,
    input: CreateCommentInput,
  ): Promise<CreatedComment> {
    const {
      record,
      postAuthorId,
      postTitle,
      postHotScore,
      commentsCount,
      parentCommentAuthorId,
    } = await this.commentsRepository.createTransactional({
      postId,
      authorId: user.uid,
      text: input.text,
      parentCommentId: input.parentCommentId ?? null,
    });

    const recipientTypes = new Map<string, 'comment' | 'reply'>();
    if (postAuthorId && postAuthorId !== user.uid) {
      recipientTypes.set(postAuthorId, 'comment');
    }
    if (parentCommentAuthorId && parentCommentAuthorId !== user.uid) {
      recipientTypes.set(parentCommentAuthorId, 'reply');
    }
    await Promise.all([
      this.algoliaService.partialUpdateHotScore(postId, postHotScore),
      ...[...recipientTypes.entries()].map(([recipientUid, type]) =>
        this.notificationsService.notify({
          recipientUid,
          actorId: user.uid,
          type,
          postId,
          postTitle,
          commentId: record.id,
          commentPreview: record.text,
        }),
      ),
    ]);

    const authors = await this.commentsRepository.findAuthorsByUids([user.uid]);
    const author = authors.get(user.uid) ?? {
      uid: user.uid,
      displayName: user.displayName || 'Chirp user',
      photoURL: user.photoURL,
    };

    return {
      ...this.toResponse(record, author),
      postStats: { commentsCount, hotScore: postHotScore },
    };
  }

  async updateComment(
    user: AuthenticatedUser,
    postId: string,
    commentId: string,
    input: UpdateCommentInput,
  ): Promise<CommentResponse> {
    const updated = await this.commentsRepository.updateOwned({
      postId,
      commentId,
      authorId: user.uid,
      text: input.text,
    });

    const authors = await this.commentsRepository.findAuthorsByUids([
      updated.authorId,
    ]);
    return this.toResponse(
      updated,
      authors.get(updated.authorId) ?? this.fallbackAuthor(updated.authorId),
    );
  }

  async deleteComment(
    user: AuthenticatedUser,
    postId: string,
    commentId: string,
  ): Promise<DeletedComment> {
    const { changed, ...stats } =
      await this.commentsRepository.deleteOwnedTransactional({
        postId,
        commentId,
        authorId: user.uid,
      });
    if (changed)
      await this.algoliaService.partialUpdateHotScore(postId, stats.hotScore);
    return { postId, ...stats };
  }

  private toResponse(
    record: CommentRecord,
    author: PostAuthorSummary | null,
  ): CommentResponse {
    return {
      id: record.id,
      postId: record.postId,
      authorId: record.isDeleted ? '' : record.authorId,
      author,
      text: record.isDeleted ? '[deleted]' : record.text,
      parentCommentId: record.parentCommentId,
      repliesCount: record.repliesCount,
      isEdited: record.isEdited,
      isDeleted: record.isDeleted,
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
}
