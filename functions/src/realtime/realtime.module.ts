import { Global, Module } from '@nestjs/common';
import { FirebaseAdminModule } from '../firebase/firebase-admin.module.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsRepository } from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';
import { RealtimeService } from './realtime.service.js';

@Global()
@Module({
  imports: [FirebaseAdminModule],
  controllers: [NotificationsController],
  providers: [RealtimeService, NotificationsRepository, NotificationsService],
  exports: [RealtimeService, NotificationsService],
})
export class RealtimeModule {}
