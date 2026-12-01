import { Module } from '@nestjs/common';
import { LlmModule } from '../../llm/llm.module';
import { ExtractionWorker } from './extraction.worker';

@Module({
  imports: [LlmModule],
  providers: [ExtractionWorker],
  exports: [ExtractionWorker],
})
export class ExtractionModule {}
