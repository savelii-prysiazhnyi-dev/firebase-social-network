import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import helmet from 'helmet';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { requestIdMiddleware } from './common/middleware/request-id.middleware.js';
import { appConfig } from './config/index.js';

const MAX_JSON_BODY_BYTES = 100 * 1024;

export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigType<typeof appConfig>>(appConfig.KEY);

  // Hosting forwards [client, proxy]. Direct function calls normally forward [client].
  // This hop limit assumes trusted forwarding and cannot authenticate the shorter path.
  app.set('trust proxy', 2);
  app.use(requestIdMiddleware);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
      res.status(413).json({
        statusCode: 413,
        error: 'Payload Too Large',
        message: 'Request body exceeds the 100kb limit',
      });
      return;
    }
    next();
  });
  app.use(express.json({ limit: '100kb' }));
  app.use(
    helmet({
      contentSecurityPolicy:
        config.nodeEnv === 'production' ? undefined : false,
    }),
  );
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
}
