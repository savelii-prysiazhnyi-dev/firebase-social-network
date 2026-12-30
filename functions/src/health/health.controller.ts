import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator.js';
import { IpOnlyThrottle } from '../common/guards/rate-limit.guard.js';
import { FirebaseAdminService } from '../firebase/firebase-admin.service.js';

const READY_CACHE_TTL_MS = 5_000;

@ApiTags('Health')
@Public()
@Controller()
export class HealthController {
  private lastReadyOkAt = 0;

  constructor(private readonly firebase: FirebaseAdminService) {}

  @Get('health')
  @SkipThrottle()
  @ApiOperation({ summary: 'Liveness probe (no Firestore touch)' })
  @ApiResponse({ status: 200, description: 'Service is alive' })
  health(): { status: string } {
    return { status: 'ok' };
  }

  @Get('ready')
  @IpOnlyThrottle(30)
  @ApiOperation({
    summary: 'Readiness probe (verifies Firestore connectivity)',
  })
  @ApiResponse({ status: 200, description: 'Firestore is reachable' })
  @ApiResponse({ status: 503, description: 'Firestore is unavailable' })
  async ready(): Promise<{ status: string; firestore: string }> {
    const now = Date.now();
    if (now - this.lastReadyOkAt < READY_CACHE_TTL_MS) {
      return { status: 'ok', firestore: 'up' };
    }

    try {
      await this.firebase.firestore.doc('_health/ping').get();
      this.lastReadyOkAt = now;
      return { status: 'ok', firestore: 'up' };
    } catch {
      this.lastReadyOkAt = 0;
      throw new ServiceUnavailableException({
        status: 'error',
        firestore: 'down',
      });
    }
  }
}
