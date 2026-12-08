import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccessTokensModule } from './access-tokens/access-tokens.module';
import { AuthModule } from './auth/auth.module';
import { ChatModule } from './chat/chat.module';
import { DevicesModule } from './devices/devices.module';
import { UserThrottlerGuard } from './common/user-throttler.guard';
import { validateEnv } from './config/env';
import { FactsModule } from './facts/facts.module';
import { HealthModule } from './health/health.module';
import { JobsModule } from './jobs/jobs.module';
import { PrismaModule } from './prisma/prisma.module';
import { RemindersModule } from './reminders/reminders.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    // 100 requests a minute per signed-in user (or IP) by default; some routes set their own.
    ThrottlerModule.forRoot({ throttlers: [{ ttl: 60_000, limit: 100 }] }),
    PrismaModule,
    AuthModule,
    HealthModule,
    JobsModule,
    FactsModule,
    ChatModule,
    AccessTokensModule,
    DevicesModule,
    RemindersModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: UserThrottlerGuard }],
})
export class AppModule {}
