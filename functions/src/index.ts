import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ExpressAdapter,
  type NestExpressApplication,
} from '@nestjs/platform-express';
import express, { type Express } from 'express';
import { onRequest } from 'firebase-functions/v2/https';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { isProductionRuntime } from './config/env.validation.js';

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

export const api = onRequest(
  {
    region: 'europe-west1',
    maxInstances: 2,
    memory: '256MiB',
    timeoutSeconds: 30,
  },
  async (req, res) => {
    await ensureInitialized();
    expressApp(req, res);
  },
);
