import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator.js';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';

@ApiTags('Health')
@SkipThrottle()
@Public()
@Controller()
export class HealthController {
  constructor(private readonly firebase: FirebaseAdminService) {}

  @Get('health')
  @ApiOperation({ summary: 'Liveness probe (no Firestore touch)' })
  @ApiResponse({ status: 200, description: 'Service is alive' })
  health(): { status: string } {
    return { status: 'ok' };
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Readiness probe (verifies Firestore connectivity)',
  })
  @ApiResponse({ status: 200, description: 'Firestore is reachable' })
  @ApiResponse({ status: 503, description: 'Firestore is unavailable' })
  async ready(): Promise<{ status: string; firestore: string }> {
    try {
      await this.firebase.firestore.doc('_health/ping').get();
      return { status: 'ok', firestore: 'up' };
    } catch {
      throw new ServiceUnavailableException({
        status: 'error',
        firestore: 'down',
      });
    }
  }
}
