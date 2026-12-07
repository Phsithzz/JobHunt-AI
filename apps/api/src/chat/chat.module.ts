import { Module } from '@nestjs/common';
import { FactsModule } from '../facts/facts.module';
import { AiWorkerModule } from '../jobs/ai-worker/ai-worker.module';
import { LlmModule } from '../llm/llm.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';

@Module({
  imports: [LlmModule, AiWorkerModule, FactsModule],
  controllers: [ChatController],
  providers: [ChatService],
  exports: [ChatService],
})
export class ChatModule {}
