import { z } from 'zod';
import { searchSorts } from '../../search/search-index.js';

const POST_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

const httpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine(
    value => value.startsWith('https://') || value.startsWith('http://'),
    { message: 'photoURL must use http or https protocol' },
  );

function validatePhotoPairing(
  data: { photoURL?: string | null; photoStoragePath?: string | null },
  ctx: z.RefinementCtx,
): void {
  const hasUrl = typeof data.photoURL === 'string';
  const hasPath = typeof data.photoStoragePath === 'string';

  if (hasUrl && !hasPath) {
    ctx.addIssue({
      code: 'custom',
      path: ['photoStoragePath'],
      message: 'photoStoragePath is required when photoURL is provided',
    });
  }
  if (hasPath && !hasUrl) {
    ctx.addIssue({
      code: 'custom',
      path: ['photoURL'],
      message: 'photoURL is required when photoStoragePath is provided',
    });
  }
  if (data.photoURL === null && hasPath) {
    ctx.addIssue({
      code: 'custom',
      path: ['photoStoragePath'],
      message: 'photoStoragePath must be null when clearing photoURL',
    });
  }
  if (data.photoStoragePath === null && data.photoURL !== null) {
    ctx.addIssue({
      code: 'custom',
      path: ['photoURL'],
      message: 'photoURL must be null when clearing photoStoragePath',
    });
  }
}

export const createPostSchema = z
  .object({
    id: z
      .string()
      .trim()
      .regex(POST_ID_REGEX, 'id must be 8-64 URL-safe characters')
      .optional(),
    title: z.string().trim().min(1).max(140),
    text: z.string().trim().min(1).max(2000),
    photoURL: httpUrlSchema.nullable().optional(),
    photoStoragePath: z.string().trim().min(1).max(512).nullable().optional(),
  })
  .strict()
  .superRefine(validatePhotoPairing);

export type CreatePostInput = z.infer<typeof createPostSchema>;

export const updatePostSchema = z
  .object({
    title: z.string().trim().min(1).max(140).optional(),
    text: z.string().trim().min(1).max(2000).optional(),
    photoURL: httpUrlSchema.nullable().optional(),
    photoStoragePath: z.string().trim().min(1).max(512).nullable().optional(),
  })
  .strict()
  .superRefine(validatePhotoPairing);

export type UpdatePostInput = z.infer<typeof updatePostSchema>;

export const listPostsQuerySchema = z.object({
  searchSort: z.enum(searchSorts).optional(),
  sort: z.enum(['hot', 'latest']).default('hot'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
  q: z.string().trim().max(100).optional(),
});

export type ListPostsQuery = z.infer<typeof listPostsQuerySchema>;

export const listUserPostsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(512).optional(),
});

export type ListUserPostsQuery = z.infer<typeof listUserPostsQuerySchema>;

export type PostReactionType = 'like' | 'dislike';

export interface PostAuthorSummary {
  uid: string;
  displayName: string;
  photoURL: string | null;
}

export interface PostResponse {
  id: string;
  authorId: string;
  author: PostAuthorSummary;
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
  items: PostResponse[];
  nextCursor: string | null;
}
