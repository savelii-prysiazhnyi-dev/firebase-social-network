import { AccountDeletionModule } from '../account-deletion/account-deletion.module.js';
import { Module } from '@nestjs/common';
import { FirebaseAdminModule } from '../firebase/firebase-admin.module.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [FirebaseAdminModule, AccountDeletionModule],
  controllers: [UsersController],
  providers: [UsersRepository, UsersService],
  exports: [UsersRepository, UsersService],
})
export class UsersModule {}
