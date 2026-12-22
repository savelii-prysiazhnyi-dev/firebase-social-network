import { Global, Module } from '@nestjs/common';
import { FirebaseAdminModule } from '../firebase/firebase-admin.module.js';
import { NotificationsController } from './notifications.controller.js';
import { RealtimeService } from './realtime.service.js';

@Global()
@Module({
  imports: [FirebaseAdminModule],
  controllers: [NotificationsController],
  providers: [RealtimeService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
