import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import {
  IdentityThrottlerGuard,
  IpThrottlerGuard,
} from '../../src/common/guards/rate-limit.guard.js';
import { FirebaseAdminService } from '../../src/firebase/firebase-admin.service.js';

export interface TestAppContext {
  app: NestExpressApplication;
  firebase: FirebaseAdminService;
}

export async function createTestApp(
  options: { enableThrottling?: boolean } = {},
): Promise<TestAppContext> {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Refusing to start test app: NODE_ENV must be "test"');
  }

  if (
    !process.env.FIRESTORE_EMULATOR_HOST ||
    !process.env.FIREBASE_AUTH_EMULATOR_HOST
  ) {
    throw new Error(
      'Refusing to start test app: Firebase Emulator host env vars are missing. Run tests via `firebase emulators:exec`.',
    );
  }

  const builder = Test.createTestingModule({
    imports: [AppModule],
  });

  if (!options.enableThrottling) {
    for (const guard of [IpThrottlerGuard, IdentityThrottlerGuard]) {
      builder.overrideProvider(guard).useValue({ canActivate: () => true });
    }
  }

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureApp(app);
  await app.init();

  const firebase = moduleRef.get(FirebaseAdminService);
  return { app, firebase };
}
