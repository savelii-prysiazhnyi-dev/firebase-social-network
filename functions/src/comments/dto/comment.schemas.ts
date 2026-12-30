import { z } from 'zod';
import { DOCUMENT_ID_REGEX } from '../../common/pipes/document-id.pipe.js';
import type { PostAuthorSummary } from '../../posts/dto/post.schemas.js';

export const createCommentSchema = z
  .object({
    text: z.string().trim().min(1).max(1000),
    parentCommentId: z
      .string()
      .trim()
      .regex(DOCUMENT_ID_REGEX, 'Invalid parentCommentId')
      .nullable()
      .optional(),
  })
  .strict();

export type CreateCommentInput = z.infer<typeof createCommentSchema>;

export const updateCommentSchema = z
  .object({
    text: z.string().trim().min(1).max(1000),
  })
  .strict();

export type UpdateCommentInput = z.infer<typeof updateCommentSchema>;

export const listCommentsQuerySchema = z.object({
  parentCommentId: z
    .string()
    .trim()
    .regex(DOCUMENT_ID_REGEX, 'Invalid parentCommentId')
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
});

export type ListCommentsQuery = z.infer<typeof listCommentsQuerySchema>;

export interface PostStats {
  commentsCount: number;
  hotScore: number;
}
export type CreatedComment = CommentResponse & { postStats: PostStats };
export type DeletedComment = PostStats & { postId: string };
export interface CommentResponse {
  id: string;
  postId: string;
  authorId: string;
  author: PostAuthorSummary | null;
  text: string;
  parentCommentId: string | null;
  repliesCount: number;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedCommentsResponse {
  items: CommentResponse[];
  nextCursor: string | null;
}
