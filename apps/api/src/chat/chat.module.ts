import { Module } from '@nestjs/common';
import { ExtractionModule } from '../jobs/extraction/extraction.module';
import { LlmModule } from '../llm/llm.module';
import { ChatService } from './chat.service';

@Module({
  imports: [LlmModule, ExtractionModule],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
