import { Module } from '@nestjs/common';
import { FirebaseAdminModule } from '../firebase/firebase-admin.module.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [FirebaseAdminModule],
  controllers: [HealthController],
})
export class HealthModule {}
