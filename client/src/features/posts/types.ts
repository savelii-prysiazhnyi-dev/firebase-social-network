export type FeedSort = 'hot' | 'latest';
export type SearchSort = FeedSort | 'relevant';

export type PostReactionType = 'like' | 'dislike';

export interface PostAuthor {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

export interface Post {
  id: string;
  authorId: string;
  author: PostAuthor;
  title: string;
  text: string;
  photoURL: string | null;
  photoStoragePath: string | null;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  hotScore: number;
  myReaction: PostReactionType | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedPostsResponse {
  items: Post[];
  nextCursor: string | null;
}

export interface CreatePostInput {
  id?: string;
  title: string;
  text: string;
  photoURL?: string | null;
  photoStoragePath?: string | null;
}

export interface UpdatePostInput {
  title?: string;
  text?: string;
  photoURL?: string | null;
  photoStoragePath?: string | null;
}
