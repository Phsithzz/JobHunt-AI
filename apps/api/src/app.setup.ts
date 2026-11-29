import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';

/**
 * Everything main.ts and the tests must set up the same way. No CORS: browsers reach the api
 * through the web app's /api proxy, so every request is same-origin.
 */
export function configureApp<T extends INestApplication>(app: T): T {
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  // The web app's proxy is the first hop, so req.ip is the browser's address (rate limits use it).
  (app as unknown as NestExpressApplication).set('trust proxy', 1);
  return app;
}
