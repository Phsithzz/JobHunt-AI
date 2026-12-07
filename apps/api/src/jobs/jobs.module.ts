import { Module } from '@nestjs/common';
import { AiWorkerModule } from './ai-worker/ai-worker.module';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';

@Module({
  imports: [AiWorkerModule],
  controllers: [JobsController],
  providers: [JobsService],
})
export class JobsModule {}
