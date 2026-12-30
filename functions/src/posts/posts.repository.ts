import { Injectable, Logger } from '@nestjs/common';
import {
  type DocumentData,
  FieldPath,
  Timestamp,
} from 'firebase-admin/firestore';
import { RepositoryError } from '../common/errors/repository-error.js';
import { isValidDocumentId } from '../common/pipes/document-id.pipe.js';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import type {
  PostAuthorSummary,
  PostReactionType,
} from './dto/post.schemas.js';
import {
  extractQueryTokens,
  matchesAllQueryTokens,
} from './utils/search-tokens.util.js';

const POSTS_COLLECTION = 'posts';
const USERS_COLLECTION = 'users';
const REACTIONS_SUBCOLLECTION = 'reactions';

export interface PostRecord {
  id: string;
  authorId: string;
  title: string;
  text: string;
  photoURL: string | null;
  photoStoragePath: string | null;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  hotScore: number;
  createdAtMs: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreatePostRecord {
  authorId: string;
  title: string;
  text: string;
  photoURL: string | null;
  photoStoragePath: string | null;
  likesCount: number;
  dislikesCount: number;
  commentsCount: number;
  hotScore: number;
  searchTokens: string[];
  createdAtMs: number;
}

export interface UpdatePostRecord {
  title?: string;
  text?: string;
  photoURL?: string | null;
  photoStoragePath?: string | null;
  searchTokens?: string[];
}

export interface PaginatedPostRecords {
  items: PostRecord[];
  nextCursor: string | null;
}

interface HotCursorPayload {
  mode: 'hot';
  hotScore: number;
  id: string;
}

interface LatestCursorPayload {
  mode: 'latest';
  createdAtMs: number;
  id: string;
}

type CursorPayload = HotCursorPayload | LatestCursorPayload;

@Injectable()
export class PostsRepository {
  private readonly logger = new Logger(PostsRepository.name);

  constructor(private readonly firebase: FirebaseAdminService) {}

  generateId(): string {
    return this.firebase.firestore.collection(POSTS_COLLECTION).doc().id;
  }

  async create(postId: string, data: CreatePostRecord): Promise<PostRecord> {
    const createdAtTs = Timestamp.fromMillis(data.createdAtMs);
    const docRef = this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .doc(postId);

    await docRef.create({
      authorId: data.authorId,
      title: data.title,
      text: data.text,
      photoURL: data.photoURL,
      photoStoragePath: data.photoStoragePath,
      likesCount: data.likesCount,
      dislikesCount: data.dislikesCount,
      commentsCount: data.commentsCount,
      hotScore: data.hotScore,
      searchTokens: data.searchTokens,
      createdAt: createdAtTs,
      updatedAt: createdAtTs,
    });

    const iso = createdAtTs.toDate().toISOString();
    return {
      id: postId,
      authorId: data.authorId,
      title: data.title,
      text: data.text,
      photoURL: data.photoURL,
      photoStoragePath: data.photoStoragePath,
      likesCount: data.likesCount,
      dislikesCount: data.dislikesCount,
      commentsCount: data.commentsCount,
      hotScore: data.hotScore,
      createdAtMs: data.createdAtMs,
      createdAt: iso,
      updatedAt: iso,
    };
  }

  async findById(postId: string): Promise<PostRecord | null> {
    const snap = await this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .doc(postId)
      .get();

    if (!snap.exists) {
      return null;
    }

    return this.toPostRecord(snap.id, snap.data() ?? {});
  }

  async findByIds(postIds: string[]): Promise<PostRecord[]> {
    const uniqueIds = [...new Set(postIds.filter(Boolean))];
    if (uniqueIds.length === 0) {
      return [];
    }

    const refs = uniqueIds.map(id =>
      this.firebase.firestore.collection(POSTS_COLLECTION).doc(id),
    );
    const snaps = await this.firebase.firestore.getAll(...refs);
    const byId = new Map<string, PostRecord>();
    for (const snap of snaps) {
      if (snap.exists) {
        byId.set(snap.id, this.toPostRecord(snap.id, snap.data() ?? {}));
      }
    }

    const ordered: PostRecord[] = [];
    for (const id of uniqueIds) {
      const record = byId.get(id);
      if (record) {
        ordered.push(record);
      }
    }
    return ordered;
  }

  async update(postId: string, patch: UpdatePostRecord): Promise<PostRecord> {
    const now = Timestamp.now();
    const docRef = this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .doc(postId);

    await docRef.update({
      ...patch,
      updatedAt: now,
    });

    const updated = await docRef.get();
    return this.toPostRecord(updated.id, updated.data() ?? {});
  }

  async findFeed(params: {
    sort: 'hot' | 'latest';
    limit: number;
    cursor?: string;
    q?: string;
  }): Promise<PaginatedPostRecords> {
    const { sort, limit, cursor, q } = params;
    const parsed = cursor ? this.decodeCursor(cursor, sort) : undefined;
    const queryTokens = q ? extractQueryTokens(q) : [];

    // If a non-empty search query has no valid >=2-char tokens, return empty immediately
    if (q && q.trim().length > 0 && queryTokens.length === 0) {
      return { items: [], nextCursor: null };
    }

    let baseQuery: FirebaseFirestore.Query =
      this.firebase.firestore.collection(POSTS_COLLECTION);

    if (queryTokens.length > 0) {
      baseQuery = baseQuery.where(
        'searchTokens',
        'array-contains',
        queryTokens[0],
      );
    }

    let query =
      sort === 'hot'
        ? baseQuery
            .orderBy('hotScore', 'desc')
            .orderBy(FieldPath.documentId(), 'desc')
        : baseQuery
            .orderBy('createdAt', 'desc')
            .orderBy(FieldPath.documentId(), 'desc');

    if (parsed) {
      if (parsed.mode === 'hot') {
        query = query.startAfter(parsed.hotScore, parsed.id);
      } else {
        query = query.startAfter(
          Timestamp.fromMillis(parsed.createdAtMs),
          parsed.id,
        );
      }
    }

    if (queryTokens.length <= 1) {
      const snap = await query.limit(limit + 1).get();
      return this.toPaginatedRecords(snap.docs, limit, sort);
    }
    return this.scanMatches(query, queryTokens, limit, sort);
  }

  private async scanMatches(
    query: FirebaseFirestore.Query,
    tokens: string[],
    limit: number,
    sort: 'hot' | 'latest',
  ): Promise<PaginatedPostRecords> {
    const items: PostRecord[] = [];
    let remaining = 100;
    let last: PostRecord | undefined;
    while (remaining > 0) {
      // A minimum batch avoids up to 100 round trips for tiny page sizes.
      const batch = Math.min(remaining, Math.max(limit, 20));
      const snap = await query.limit(batch + 1).get();
      for (const doc of snap.docs) {
        // This document is unconsumed lookahead. Resume after the previous candidate.
        if (last && (items.length === limit || remaining === 0)) {
          return { items, nextCursor: this.encodeCursor(last, sort) };
        }
        last = this.toPostRecord(doc.id, doc.data());
        remaining--;
        if (matchesAllQueryTokens(last.title, last.text, tokens))
          items.push(last);
      }
      if (snap.size <= batch) break;
      query = query.startAfter(snap.docs[snap.size - 1]);
    }
    return { items, nextCursor: null };
  }

  async findByAuthor(params: {
    authorId: string;
    limit: number;
    cursor?: string;
  }): Promise<PaginatedPostRecords> {
    const { authorId, limit, cursor } = params;
    let query = this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .where('authorId', '==', authorId)
      .orderBy('createdAt', 'desc')
      .orderBy(FieldPath.documentId(), 'desc');

    if (cursor) {
      const parsed = this.decodeCursor(cursor, 'latest');
      if (parsed.mode === 'latest') {
        query = query.startAfter(
          Timestamp.fromMillis(parsed.createdAtMs),
          parsed.id,
        );
      }
    }

    const snap = await query.limit(limit + 1).get();
    return this.toPaginatedRecords(snap.docs, limit, 'latest');
  }

  async findAuthorsByUids(
    uids: string[],
  ): Promise<Map<string, PostAuthorSummary>> {
    const uniqueUids = [...new Set(uids.filter(Boolean))];
    const map = new Map<string, PostAuthorSummary>();
    if (uniqueUids.length === 0) {
      return map;
    }

    const refs = uniqueUids.map(uid =>
      this.firebase.firestore.collection(USERS_COLLECTION).doc(uid),
    );
    const snaps = await this.firebase.firestore.getAll(...refs);

    for (const snap of snaps) {
      if (!snap.exists) {
        continue;
      }
      const data = snap.data() ?? {};
      map.set(snap.id, {
        uid: snap.id,
        displayName:
          typeof data.displayName === 'string' && data.displayName.trim()
            ? data.displayName
            : 'Chirp user',
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
      });
    }

    return map;
  }

  async findUserReactionsForPosts(
    postIds: string[],
    uid: string,
  ): Promise<Map<string, PostReactionType>> {
    const uniquePostIds = [...new Set(postIds.filter(Boolean))];
    const map = new Map<string, PostReactionType>();
    if (uniquePostIds.length === 0 || !uid) {
      return map;
    }

    const refs = uniquePostIds.map(postId =>
      this.firebase.firestore
        .collection(POSTS_COLLECTION)
        .doc(postId)
        .collection(REACTIONS_SUBCOLLECTION)
        .doc(uid),
    );
    const snaps = await this.firebase.firestore.getAll(...refs);

    for (let i = 0; i < snaps.length; i += 1) {
      const snap = snaps[i];
      if (!snap.exists) {
        continue;
      }
      const type: unknown = snap.data()?.type;
      if (type === 'like' || type === 'dislike') {
        map.set(uniquePostIds[i], type);
      }
    }

    return map;
  }

  async deletePostCascade(
    postId: string,
    photoStoragePath: string | null,
  ): Promise<void> {
    const docRef = this.firebase.firestore
      .collection(POSTS_COLLECTION)
      .doc(postId);
    await this.firebase.firestore.recursiveDelete(docRef);

    if (photoStoragePath) {
      await this.deleteStorageObject(photoStoragePath);
    }
  }

  async deleteStorageObject(storagePath: string): Promise<void> {
    try {
      await this.firebase.storage
        .bucket()
        .file(storagePath)
        .delete({ ignoreNotFound: true });
    } catch (err) {
      this.logger.warn(
        `Failed to delete storage object ${storagePath}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private toPaginatedRecords(
    docs: FirebaseFirestore.QueryDocumentSnapshot[],
    limit: number,
    mode: 'hot' | 'latest',
  ): PaginatedPostRecords {
    const hasMore = docs.length > limit;
    const pageDocs = hasMore ? docs.slice(0, limit) : docs;
    const items = pageDocs.map(doc => this.toPostRecord(doc.id, doc.data()));

    if (!hasMore || items.length === 0) {
      return { items, nextCursor: null };
    }

    const last = items[items.length - 1];
    return { items, nextCursor: this.encodeCursor(last, mode) };
  }
  private encodeCursor(last: PostRecord, mode: 'hot' | 'latest'): string {
    const payload: CursorPayload =
      mode === 'hot'
        ? { mode: 'hot', hotScore: last.hotScore, id: last.id }
        : { mode: 'latest', createdAtMs: last.createdAtMs, id: last.id };

    return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  }

  private decodeCursor(
    raw: string,
    expectedMode: 'hot' | 'latest',
  ): CursorPayload {
    try {
      const parsed = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;

      if (
        parsed.mode === 'hot' &&
        expectedMode === 'hot' &&
        typeof parsed.hotScore === 'number' &&
        Number.isFinite(parsed.hotScore) &&
        isValidDocumentId(parsed.id)
      ) {
        return { mode: 'hot', hotScore: parsed.hotScore, id: parsed.id };
      }

      if (
        parsed.mode === 'latest' &&
        expectedMode === 'latest' &&
        typeof parsed.createdAtMs === 'number' &&
        Number.isSafeInteger(parsed.createdAtMs) &&
        parsed.createdAtMs >= 0 &&
        parsed.createdAtMs <= 253_402_300_799_999 &&
        isValidDocumentId(parsed.id)
      ) {
        Timestamp.fromMillis(parsed.createdAtMs);
        return {
          mode: 'latest',
          createdAtMs: parsed.createdAtMs,
          id: parsed.id,
        };
      }
    } catch {
      // Reject invalid cursor payloads below.
    }

    throw new RepositoryError('invalid_cursor');
  }

  private toPostRecord(id: string, data: DocumentData): PostRecord {
    const createdAtMs = this.toMillis(data.createdAt);
    const updatedAtMs = this.toMillis(data.updatedAt, createdAtMs);

    return {
      id,
      authorId: typeof data.authorId === 'string' ? data.authorId : '',
      title: typeof data.title === 'string' ? data.title : '',
      text: typeof data.text === 'string' ? data.text : '',
      photoURL: typeof data.photoURL === 'string' ? data.photoURL : null,
      photoStoragePath:
        typeof data.photoStoragePath === 'string'
          ? data.photoStoragePath
          : null,
      likesCount: typeof data.likesCount === 'number' ? data.likesCount : 0,
      dislikesCount:
        typeof data.dislikesCount === 'number' ? data.dislikesCount : 0,
      commentsCount:
        typeof data.commentsCount === 'number' ? data.commentsCount : 0,
      hotScore: typeof data.hotScore === 'number' ? data.hotScore : 0,
      createdAtMs,
      createdAt: new Date(createdAtMs).toISOString(),
      updatedAt: new Date(updatedAtMs).toISOString(),
    };
  }

  private toMillis(value: unknown, fallback = Date.now()): number {
    if (value instanceof Timestamp) {
      return value.toMillis();
    }
    if (typeof value === 'string') {
      const ms = Date.parse(value);
      return Number.isNaN(ms) ? fallback : ms;
    }
    return fallback;
  }
}
