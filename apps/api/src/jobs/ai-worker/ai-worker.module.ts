import { Module } from '@nestjs/common';
import { FactsModule } from '../../facts/facts.module';
import { LlmModule } from '../../llm/llm.module';
import { MatchTask } from '../../match/match.task';
import { ExtractionTask } from '../extraction/extraction.task';
import { AI_TASKS } from './ai-task';
import { AiWorker } from './ai.worker';

@Module({
  imports: [LlmModule, FactsModule],
  providers: [
    ExtractionTask,
    MatchTask,
    // Tie-break order: an analysis queued at the same moment as a match goes first.
    {
      provide: AI_TASKS,
      inject: [ExtractionTask, MatchTask],
      useFactory: (analysis: ExtractionTask, match: MatchTask) => [analysis, match],
    },
    AiWorker,
  ],
  exports: [AiWorker],
})
export class AiWorkerModule {}
