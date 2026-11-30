import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ACCESS_COOKIE } from './auth/auth-cookies';

export const ACCESS_COOKIE_AUTH = 'access_token';

/**
 * OpenAPI docs at /api/docs (JSON at /api/docs-json). Request bodies come straight from the
 * shared Zod schemas: Zod 4.2+ exposes JSON Schema through Standard Schema, so there are no DTO
 * classes to keep in sync.
 */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('JobHunt AI API')
    .setDescription('Sign in sets httpOnly cookies; the docs UI sends them automatically.')
    .setVersion('0.1.0')
    .addCookieAuth(ACCESS_COOKIE, undefined, ACCESS_COOKIE_AUTH)
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, config));
}
