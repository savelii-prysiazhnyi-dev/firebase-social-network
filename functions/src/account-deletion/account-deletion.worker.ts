import { Injectable, Logger } from '@nestjs/common';
import { UsersRepository } from '../users/users.repository.js';
import { AlgoliaService } from '../search/algolia.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AccountDeletionQueue } from './account-deletion.queue.js';
import {
  AccountDeletionRepository,
  type Claim,
} from './account-deletion.repository.js';

@Injectable()
export class AccountDeletionWorker {
  private readonly logger = new Logger(AccountDeletionWorker.name);
  constructor(
    private readonly jobs: AccountDeletionRepository,
    private readonly queue: AccountDeletionQueue,
    private readonly users: UsersRepository,
    private readonly realtime: RealtimeService,
    private readonly algolia: AlgoliaService,
  ) {}

  async process(uid: string): Promise<void> {
    const claim = await this.jobs.claim(uid);
    if (!claim) return;
    let complete: boolean;
    try {
      complete = await this.runPage(claim);
    } catch (error) {
      await this.jobs.release(claim, 'retry', error);
      this.logger.warn({
        message: 'Account deletion page failed',
        uid,
        stage: claim.stage,
      });
      throw error;
    }
    const next = await this.jobs.release(claim, complete ? 'advance' : 'more');
    // Scheduled recovery picks up the delayed sweep after old tokens expire.
    if (next && next !== 'done' && claim.stage !== 'delete_auth')
      await this.queue.enqueue(uid);
  }

  private async runPage(claim: Claim): Promise<boolean> {
    const { uid, stage } = claim;
    switch (stage) {
      case 'disable_auth':
        await this.realtime.setDeletionMarker(uid, true);
        await this.users.disableAndRevokeAuthUser(uid);
        break;
      case 'final_reactions':
      case 'reactions':
      case 'final_comments':
      case 'comments': {
        const scores = new Map<string, number>();
        try {
          return await (stage === 'reactions' || stage === 'final_reactions'
            ? this.users.cleanupUserReactions(uid, scores)
            : this.users.cleanupUserComments(uid, scores));
        } finally {
          // A later item may fail after earlier transactions have already committed.
          const entries = [...scores];
          for (let i = 0; i < entries.length; i += 5)
            await Promise.all(
              entries
                .slice(i, i + 5)
                .map(([id, score]) =>
                  this.algolia.partialUpdateHotScore(id, score),
                ),
            );
        }
      }
      case 'final_posts':
      case 'posts':
        return this.users.cleanupPosts(uid);
      case 'final_profile':
      case 'profile':
        return this.users.cleanupProfile(uid);
      case 'storage':
      case 'final_storage':
        return this.users.cleanupStorage(uid);
      case 'realtime':
      case 'final_realtime': {
        await this.realtime.cleanupUserRealtimeData(uid);
        const cursor = await this.realtime.removeTypingPage(uid, claim.cursor);
        if (cursor) {
          claim.cursor = cursor;
          return false;
        }
        if (stage === 'final_realtime')
          await this.realtime.setDeletionMarker(uid, false);
        break;
      }
      case 'final_algolia':
      case 'algolia':
        await this.algolia.deletePostsByAuthor(uid);
        break;
      case 'delete_auth':
        await this.users.deleteAuthUser(uid);
        break;
      case 'done':
        break;
    }
    return true;
  }
}
