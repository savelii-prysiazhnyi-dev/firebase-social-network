import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { type Algoliasearch, algoliasearch } from 'algoliasearch';
import { searchIndices, type SearchSort } from './search-index.js';
import { algoliaConfig } from '../config/algolia.config.js';

export interface AlgoliaPostObject {
  objectID: string;
  authorId: string;
  title: string;
  text: string;
  hotScore: number;
  createdAtMs: number;
}

export interface AlgoliaSearchPage {
  postIds: string[];
  nextCursor: string | null;
}

interface AlgoliaCursorPayload {
  mode: 'algolia';
  page: number;
  sort: SearchSort;
}

@Injectable()
export class AlgoliaService {
  private readonly logger = new Logger(AlgoliaService.name);
  private readonly client: Algoliasearch | null;
  private readonly indexName: string;

  constructor(
    @Inject(algoliaConfig.KEY)
    config: ConfigType<typeof algoliaConfig>,
  ) {
    this.indexName = config.indexName;
    if (config.appId && config.apiKey) {
      this.client = algoliasearch(config.appId, config.apiKey);
    } else {
      this.client = null;
    }
  }

  isEnabled(): boolean {
    return this.client !== null;
  }

  async upsertPost(post: AlgoliaPostObject): Promise<void> {
    if (!this.client) return;
    try {
      await this.client.saveObject({
        indexName: this.indexName,
        body: post as unknown as Record<string, unknown>,
      });
    } catch (err) {
      this.logFailure('upsertPost', err);
    }
  }

  async partialUpdateHotScore(postId: string, hotScore: number): Promise<void> {
    if (!this.client || !postId) return;
    try {
      await this.client.partialUpdateObject({
        indexName: this.indexName,
        objectID: postId,
        attributesToUpdate: { hotScore },
        createIfNotExists: false,
      });
    } catch (err) {
      this.logFailure('partialUpdateHotScore', err);
    }
  }

  async deletePost(postId: string): Promise<void> {
    if (!this.client || !postId) return;
    try {
      await this.client.deleteObject({
        indexName: this.indexName,
        objectID: postId,
      });
    } catch (err) {
      this.logFailure('deletePost', err);
    }
  }

  async deletePostsByAuthor(authorId: string): Promise<void> {
    if (!this.client || !authorId) return;
    const escapedAuthorId = authorId
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
    const { taskID } = await this.client.deleteBy({
      indexName: this.indexName,
      deleteByParams: {
        filters: `authorId:"${escapedAuthorId}"`,
      },
    });
    await this.client.waitForTask({ indexName: this.indexName, taskID });
  }

  async searchPosts(params: {
    query: string;
    sort?: SearchSort;
    limit: number;
    cursor?: string;
  }): Promise<AlgoliaSearchPage | null> {
    if (!this.client) {
      return null;
    }

    const sort = params.sort ?? 'relevant';
    const page = params.cursor ? this.decodeCursor(params.cursor, sort) : 0;

    try {
      const res = await this.client.searchSingleIndex<{ objectID: string }>({
        indexName: searchIndices(this.indexName)[sort],
        searchParams: {
          query: params.query,
          page,
          hitsPerPage: params.limit,
          attributesToRetrieve: ['objectID'],
        },
      });

      const postIds = res.hits
        .map(hit => hit.objectID)
        .filter((id): id is string => typeof id === 'string' && id.length > 0);
      const nbPages = typeof res.nbPages === 'number' ? res.nbPages : 0;
      const nextCursor =
        page + 1 < nbPages ? this.encodeCursor(page + 1, sort) : null;

      return { postIds, nextCursor };
    } catch (err) {
      this.logFailure('searchPosts', err);
      return null;
    }
  }

  isAlgoliaCursor(raw?: string, sort: SearchSort = 'relevant'): boolean {
    if (!raw) return false;
    try {
      const parsed = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
      if (parsed.mode !== 'algolia') return false;
    } catch {
      return false;
    }
    this.decodeCursor(raw, sort);
    return true;
  }

  encodeCursor(page: number, sort: SearchSort = 'relevant'): string {
    const payload: AlgoliaCursorPayload = { mode: 'algolia', page, sort };
    return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  }

  decodeCursor(raw: string, sort: SearchSort = 'relevant'): number {
    try {
      const parsed = JSON.parse(
        Buffer.from(raw, 'base64url').toString('utf8'),
      ) as Record<string, unknown>;
      if (
        parsed.mode === 'algolia' &&
        (parsed.sort === undefined ? 'relevant' : parsed.sort) === sort &&
        typeof parsed.page === 'number' &&
        Number.isSafeInteger(parsed.page) &&
        parsed.page >= 0 &&
        parsed.page <= 10_000
      ) {
        return parsed.page;
      }
    } catch {
      // Fall through to BadRequestException
    }
    throw new BadRequestException('Invalid pagination cursor');
  }

  private logFailure(operation: string, err: unknown): void {
    // Provider errors may include request metadata or credentials.
    const status =
      err &&
      typeof err === 'object' &&
      'status' in err &&
      typeof err.status === 'number'
        ? err.status
        : undefined;
    this.logger.warn({
      message: 'Algolia operation failed',
      operation,
      status,
    });
  }
}
