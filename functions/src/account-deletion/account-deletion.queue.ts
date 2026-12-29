import { Injectable, Logger } from '@nestjs/common';
import { getFunctions } from 'firebase-admin/functions';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AccountDeletionRepository } from './account-deletion.repository.js';

export const region = 'europe-west1';

@Injectable()
export class AccountDeletionQueue {
  private readonly logger = new Logger(AccountDeletionQueue.name);
  constructor(
    private readonly firebase: FirebaseAdminService,
    private readonly jobs: AccountDeletionRepository,
    private readonly realtime: RealtimeService,
  ) {}

  async request(uid: string): Promise<void> {
    if (await this.jobs.request(uid)) {
      // The worker repeats this write before disabling Auth if RTDB is unavailable.
      // RTDB may buffer writes indefinitely while disconnected.
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          this.realtime.setDeletionMarker(uid, true),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error('Marker timeout')), 2000);
          }),
        ]);
      } catch {
        this.logger.warn({
          message: 'Deletion marker pending worker retry',
          uid,
        });
      } finally {
        clearTimeout(timer);
      }
      try {
        await this.enqueue(uid);
      } catch {
        // The job is durable. Scheduled recovery retries even if dispatch failed.
        this.logger.error({ message: 'Account deletion enqueue failed', uid });
      }
    }
  }

  async enqueue(uid: string): Promise<void> {
    // Standalone Nest dev server polls the same jobs without cloud credentials.
    if (
      process.env.FIRESTORE_EMULATOR_HOST &&
      !process.env.CLOUD_TASKS_EMULATOR_HOST
    )
      return;
    await getFunctions(this.firebase.app)
      .taskQueue<{ uid: string }>(
        `locations/${region}/functions/processAccountDeletion`,
      )
      .enqueue({ uid }, { dispatchDeadlineSeconds: 320 });
  }

  async recover(): Promise<void> {
    const due = await this.jobs.due();
    await Promise.all(due.map(uid => this.enqueue(uid)));
  }
}
