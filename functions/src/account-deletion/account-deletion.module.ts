import { Module } from '@nestjs/common';
import { FirebaseAdminModule } from '../firebase/firebase-admin.module.js';
import { UsersRepository } from '../users/users.repository.js';
import { AccountDeletionQueue } from './account-deletion.queue.js';
import { AccountDeletionRepository } from './account-deletion.repository.js';
import { AccountDeletionWorker } from './account-deletion.worker.js';

@Module({
  imports: [FirebaseAdminModule],
  providers: [
    UsersRepository,
    AccountDeletionQueue,
    AccountDeletionRepository,
    AccountDeletionWorker,
  ],
  exports: [AccountDeletionQueue, UsersRepository],
})
export class AccountDeletionModule {}
