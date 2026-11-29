import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { configureApp } from './app.setup';
import { AppModule } from './app.module';
import type { Env } from './config/env';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  // The docs list every route, so production does not serve them.
  configureApp(app, { swagger: config.get('NODE_ENV', { infer: true }) !== 'production' });
  await app.listen(config.get('PORT', { infer: true }));
}
void bootstrap();
