import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { FirebasePushSender } from './firebase-push-sender';
import { disabledPushSender, PUSH_SENDER } from './push-sender';

@Module({
  providers: [
    {
      provide: PUSH_SENDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const file = config.get('FIREBASE_SERVICE_ACCOUNT_FILE', { infer: true });
        return file ? FirebasePushSender.fromFile(file) : disabledPushSender;
      },
    },
  ],
  exports: [PUSH_SENDER],
})
export class PushModule {}
