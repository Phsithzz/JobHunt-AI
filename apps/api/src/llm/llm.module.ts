import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { GpuGate } from './gpu-gate';
import { LLM_PROVIDER } from './llm-provider';
import { OllamaProvider } from './ollama.provider';

@Module({
  providers: [
    GpuGate,
    {
      provide: LLM_PROVIDER,
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) =>
        new OllamaProvider({
          url: config.get('OLLAMA_URL', { infer: true }),
          model: config.get('OLLAMA_MODEL', { infer: true }),
          numCtx: config.get('OLLAMA_NUM_CTX', { infer: true }),
          numPredict: config.get('CHAT_NUM_PREDICT', { infer: true }),
          timeoutMs: config.get('OLLAMA_TIMEOUT_MS', { infer: true }),
        }),
    },
  ],
  exports: [LLM_PROVIDER, GpuGate],
})
export class LlmModule {}
