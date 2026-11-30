import { INestApplication, StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { setupSwagger } from './swagger';

export interface ConfigureAppOptions {
  /** Serve the OpenAPI docs. Off unless asked for, so a forgotten flag never exposes them. */
  swagger?: boolean;
  /**
   * Proxies in front of the api that are trusted to set X-Forwarded-For. 0 (the default) means
   * req.ip is the socket address: the Next.js app forwards whatever X-Forwarded-For the browser
   * sent, so trusting it would let anyone pick their own rate-limit key.
   */
  trustProxyHops?: number;
}

/**
 * Everything main.ts and the tests must set up the same way. No CORS: browsers reach the api
 * through the web app's /api proxy, so every request is same-origin.
 */
export function configureApp<T extends INestApplication>(
  app: T,
  { swagger = false, trustProxyHops = 0 }: ConfigureAppOptions = {},
): T {
  app.setGlobalPrefix('api');
  app.use(cookieParser());
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
  (app as unknown as NestExpressApplication).set('trust proxy', trustProxyHops || false);
  if (swagger) setupSwagger(app);
  return app;
}
