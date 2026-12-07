import { Module } from '@nestjs/common';
import { LlmModule } from '../../llm/llm.module';
import { ExtractionTask } from '../extraction/extraction.task';
import { AI_TASKS } from './ai-task';
import { AiWorker } from './ai.worker';

@Module({
  imports: [LlmModule],
  providers: [
    ExtractionTask,
    // Tie-break order: an analysis queued at the same moment as a match goes first.
    { provide: AI_TASKS, inject: [ExtractionTask], useFactory: (e: ExtractionTask) => [e] },
    AiWorker,
  ],
  exports: [AiWorker],
})
export class AiWorkerModule {}
