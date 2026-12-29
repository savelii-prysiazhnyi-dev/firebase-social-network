import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { Timestamp } from 'firebase-admin/firestore';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';

export const stages = [
  'disable_auth',
  'reactions',
  'comments',
  'posts',
  'profile',
  'storage',
  'realtime',
  'algolia',
  'delete_auth',
  'final_reactions',
  'final_comments',
  'final_posts',
  'final_profile',
  'final_algolia',
  'final_storage',
  'final_realtime',
  'done',
] as const;
export type Stage = (typeof stages)[number];

interface Job {
  stage: Stage;
  cursor?: string | null;
  status: 'pending' | 'processing' | 'failed' | 'completed';
  owner: string | null;
  attempts: number;
  recoverAt: Timestamp | null;
}
export interface Claim {
  uid: string;
  owner: string;
  stage: Stage;
  cursor?: string | null;
}

// Persist only known error codes. Provider messages can contain credentials or user data.
const safeCodes = new Set([
  'auth/insufficient-permission',
  'auth/internal-error',
  'auth/network-request-failed',
  'permission_denied',
  'PERMISSION_DENIED',
  'UNAVAILABLE',
  'ETIMEDOUT',
  'ECONNRESET',
  'ENOTFOUND',
]);
function failureCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = error.code;
    if (typeof code === 'string' && safeCodes.has(code)) return code;
    if (
      typeof code === 'number' &&
      Number.isInteger(code) &&
      code >= 0 &&
      code < 600
    )
      return String(code);
  }
  return 'unknown';
}

const leaseMs = 360_000;
const maxAttempts = 10;
export const deletionCollection = 'accountDeletionJobs';

@Injectable()
export class AccountDeletionRepository {
  private readonly logger = new Logger(AccountDeletionRepository.name);
  constructor(private readonly firebase: FirebaseAdminService) {}
  private get jobs() {
    return this.firebase.firestore.collection(deletionCollection);
  }

  async request(uid: string): Promise<boolean> {
    const ref = this.jobs.doc(uid);
    return this.firebase.firestore.runTransaction(async tx => {
      if ((await tx.get(ref)).exists) return false;
      const now = Timestamp.now();
      tx.create(ref, {
        stage: stages[0],
        status: 'pending',
        owner: null,
        attempts: 0,
        createdAt: now,
        updatedAt: now,
        recoverAt: now,
      });
      return true;
    });
  }

  async due(): Promise<string[]> {
    const page = await this.jobs
      .where('recoverAt', '<=', Timestamp.now())
      .limit(100)
      .get();
    return page.docs.map(doc => doc.id);
  }

  async claim(uid: string): Promise<Claim | null> {
    const ref = this.jobs.doc(uid);
    const owner = randomUUID();
    const result = await this.firebase.firestore.runTransaction(async tx => {
      const job = (await tx.get(ref)).data() as Job | undefined;
      const now = Timestamp.now();
      if (!job?.recoverAt || job.recoverAt.toMillis() > now.toMillis())
        return null;
      if (job.attempts >= maxAttempts) {
        tx.update(ref, {
          ...(job.owner
            ? {
                lastFailedAt: now,
                lastFailedStage: job.stage,
                lastErrorCode: 'lease_expired',
              }
            : {}),
          status: 'failed',
          owner: null,
          recoverAt: null,
          updatedAt: now,
        });
        return 'failed' as const;
      }
      tx.update(ref, {
        status: 'processing',
        owner,
        attempts: job.attempts + 1,
        updatedAt: now,
        recoverAt: Timestamp.fromMillis(now.toMillis() + leaseMs),
      });
      return { uid, owner, stage: job.stage, cursor: job.cursor };
    });
    if (result === 'failed') {
      this.logger.error({ message: 'Account deletion exhausted retries', uid });
      return null;
    }
    return result;
  }

  // A crashed worker loses its lease. A late result cannot advance the new worker's job.
  async release(
    claim: Claim,
    outcome: 'retry' | 'more' | 'advance',
    error?: unknown,
  ): Promise<Stage | null> {
    const ref = this.jobs.doc(claim.uid);
    return this.firebase.firestore.runTransaction(async tx => {
      const job = (await tx.get(ref)).data() as Job | undefined;
      if (job?.owner !== claim.owner) return null;
      const stage =
        outcome === 'advance'
          ? stages[stages.indexOf(job.stage) + 1]
          : job.stage;
      const now = Timestamp.now();
      const completed = stage === 'done';
      // Allow existing ID tokens to expire before checking direct writes again.
      const delay =
        job.stage === 'delete_auth' && stage === 'final_reactions'
          ? 65 * 60_000
          : 0;
      tx.update(ref, {
        stage,
        cursor: outcome === 'advance' ? null : (claim.cursor ?? null),
        owner: null,
        status: completed ? 'completed' : 'pending',
        ...(outcome === 'retry'
          ? {
              lastFailedAt: now,
              lastFailedStage: job.stage,
              lastErrorCode: failureCode(error),
            }
          : {}),
        attempts: outcome === 'retry' ? job.attempts : 0,
        updatedAt: now,
        recoverAt: completed
          ? null
          : Timestamp.fromMillis(now.toMillis() + delay),
        ...(completed
          ? {
              completedAt: now,
              expiresAt: Timestamp.fromMillis(now.toMillis() + 7 * 86400_000),
            }
          : {}),
      });
      return stage;
    });
  }
}
