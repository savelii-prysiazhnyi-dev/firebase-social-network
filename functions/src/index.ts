import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ExpressAdapter,
  type NestExpressApplication,
} from '@nestjs/platform-express';
import express, { type Express } from 'express';
import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { isProductionRuntime } from './config/env.validation.js';

import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { z } from 'zod';
import { AccountDeletionWorker } from './account-deletion/account-deletion.worker.js';
import {
  AccountDeletionQueue,
  region,
} from './account-deletion/account-deletion.queue.js';

const expressApp: Express = express();
let initPromise: Promise<void> | undefined;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      const isProd = isProductionRuntime();
      const app = await NestFactory.create<NestExpressApplication>(
        AppModule,
        new ExpressAdapter(expressApp),
        {
          logger: new ConsoleLogger({
            json: true,
            logLevels: isProd
              ? ['log', 'warn', 'error', 'fatal']
              : ['log', 'warn', 'error', 'fatal', 'debug'],
            redact: ['password', 'authorization'],
          }),
        },
      );
      configureApp(app);
      await app.init();
    })().catch((err: unknown) => {
      initPromise = undefined;
      throw err;
    });
  }
  return initPromise;
}

// The nonsecret app ID is available during Firebase deployment discovery.
const searchSecrets = process.env.ALGOLIA_APP_ID?.trim()
  ? [defineSecret('ALGOLIA_API_KEY')]
  : [];
export const api = onRequest(
  {
    region: 'europe-west1',
    secrets: searchSecrets,
    maxInstances: 2,
    memory: '256MiB',
    timeoutSeconds: 30,
  },
  async (req, res) => {
    await ensureInitialized();
    expressApp(req, res);
  },
);

let background:
  ReturnType<typeof NestFactory.createApplicationContext> | undefined;
function backgroundContext() {
  return (background ??= NestFactory.createApplicationContext(AppModule, {
    logger: new ConsoleLogger({ json: true }),
    abortOnError: false,
  }).catch((error: unknown) => {
    background = undefined;
    throw error;
  }));
}

export const processAccountDeletion = onTaskDispatched(
  {
    region,
    secrets: searchSecrets,
    timeoutSeconds: 300,
    memory: '256MiB',
    maxInstances: 2,
    retryConfig: {
      maxAttempts: 10,
      minBackoffSeconds: 30,
      maxBackoffSeconds: 600,
      maxDoublings: 4,
    },
    rateLimits: { maxConcurrentDispatches: 2, maxDispatchesPerSecond: 2 },
  },
  async request => {
    const { uid } = z
      .object({
        uid: z
          .string()
          .min(1)
          .max(128)
          .regex(/^[^/]+$/),
      })
      .parse(request.data);
    const app = await backgroundContext();
    await app.get(AccountDeletionWorker).process(uid);
  },
);

export const recoverAccountDeletions = onSchedule(
  { region, schedule: 'every 5 minutes', maxInstances: 1 },
  async () => {
    const app = await backgroundContext();
    await app.get(AccountDeletionQueue).recover();
  },
);
