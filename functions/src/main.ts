import { AccountDeletionRepository } from './account-deletion/account-deletion.repository.js';
import { AccountDeletionWorker } from './account-deletion/account-deletion.worker.js';
import 'reflect-metadata';
import { ConsoleLogger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { appConfig } from './config/index.js';

async function bootstrap(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new ConsoleLogger({
      json: isProd,
      logLevels: isProd
        ? ['log', 'warn', 'error', 'fatal']
        : ['log', 'warn', 'error', 'fatal', 'debug'],
      redact: ['password', 'authorization'],
    }),
  });

  configureApp(app);

  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);

  if (config.nodeEnv !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Twitter-like Firebase API')
      .setDescription('NestJS 12 REST API running on Firebase Cloud Functions')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  if (
    !isProd &&
    process.env.FIRESTORE_EMULATOR_HOST &&
    process.env.FIREBASE_AUTH_EMULATOR_HOST &&
    process.env.FIREBASE_STORAGE_EMULATOR_HOST &&
    process.env.FIREBASE_DATABASE_EMULATOR_HOST
  ) {
    const jobs = app.get(AccountDeletionRepository);
    const worker = app.get(AccountDeletionWorker);
    const logger = new ConsoleLogger('LocalDeletionWorker');
    const poll = async () => {
      try {
        for (const uid of await jobs.due()) await worker.process(uid);
      } catch {
        logger.warn('Local account deletion will retry');
      } finally {
        setTimeout(() => void poll(), 1000).unref();
      }
    };
    void poll();
  }
  await app.listen(config.port, '0.0.0.0');
}

void bootstrap();
