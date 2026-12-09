import { Module } from '@nestjs/common';
import { DevicesModule } from '../devices/devices.module';
import { PushModule } from '../push/push.module';
import { ReminderWorker } from './reminder.worker';

@Module({
  imports: [DevicesModule, PushModule],
  providers: [ReminderWorker],
})
export class RemindersModule {}
