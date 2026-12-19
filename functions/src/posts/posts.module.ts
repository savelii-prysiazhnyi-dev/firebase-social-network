import { Module } from '@nestjs/common';
import { FirebaseAdminModule } from '../firebase/firebase-admin.module.js';
import { PostsController } from './posts.controller.js';
import { PostsRepository } from './posts.repository.js';
import { PostsService } from './posts.service.js';
import { UserPostsController } from './user-posts.controller.js';

@Module({
  imports: [FirebaseAdminModule],
  controllers: [PostsController, UserPostsController],
  providers: [PostsRepository, PostsService],
  exports: [PostsService, PostsRepository],
})
export class PostsModule {}
