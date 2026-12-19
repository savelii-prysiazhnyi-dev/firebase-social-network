import type { PostAuthor } from '../posts/types';

export interface Comment {
  id: string;
  postId: string;
  authorId: string;
  author: PostAuthor | null;
  text: string;
  parentCommentId: string | null;
  repliesCount: number;
  isEdited: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedCommentsResponse {
  items: Comment[];
  nextCursor: string | null;
}

export interface CreateCommentInput {
  text: string;
  parentCommentId?: string | null;
}

export interface UpdateCommentInput {
  text: string;
}
