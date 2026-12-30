import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { CommentsModule } from './comments/comments.module.js';
import { FirebaseAuthGuard } from './common/guards/firebase-auth.guard.js';
import {
  handlerPolicy,
  IdentityThrottlerGuard,
  IpThrottlerGuard,
} from './common/guards/rate-limit.guard.js';
import { configLoaders } from './config/index.js';
import { validateEnv } from './config/env.validation.js';
import { FirebaseAdminModule } from './firebase/firebase-admin.module.js';
import { HealthModule } from './health/health.module.js';
import { PostsModule } from './posts/posts.module.js';
import { ReactionsModule } from './reactions/reactions.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { SearchModule } from './search/search.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      load: configLoaders,
    }),
    ThrottlerModule.forRoot([handlerPolicy]),
    FirebaseAdminModule,
    RealtimeModule,
    SearchModule,
    HealthModule,
    UsersModule,
    PostsModule,
    ReactionsModule,
    CommentsModule,
  ],
  providers: [
    IpThrottlerGuard,
    {
      provide: APP_GUARD,
      useExisting: IpThrottlerGuard,
    },
    FirebaseAuthGuard,
    {
      provide: APP_GUARD,
      useExisting: FirebaseAuthGuard,
    },
    IdentityThrottlerGuard,
    {
      provide: APP_GUARD,
      useExisting: IdentityThrottlerGuard,
    },
  ],
})
export class AppModule {}
