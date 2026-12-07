import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  jobExtractionSchema,
  type ChatMessage,
  type ChatMessageStatus,
  type ChatStreamEvent,
} from '@jobhunt/shared';
import type { Env } from '../config/env';
import { FactsService } from '../facts/facts.service';
import { selectFacts } from '../facts/select-facts';
import { AiWorker } from '../jobs/ai-worker/ai.worker';
import { GpuGate } from '../llm/gpu-gate';
import { LlmError } from '../llm/llm-errors';
import {
  LLM_PROVIDER,
  type LlmChatMessage,
  type LlmProvider,
  type LlmUsage,
} from '../llm/llm-provider';
import { PrismaService } from '../prisma/prisma.service';
import { toChatMessageDto } from './chat.mapper';
import { buildChatPrompt, chatFactBudget, ChatTooLongError } from './chat-prompt';
import { citedFactIds, labelCitations, resolveCitations } from './citations';

const PURPOSE = 'chat';
const BUSY = 'An answer is still being written';
const NOT_SAVED = 'The answer could not be saved. Try again.';
const UNEXPECTED = 'The answer failed. Try again.';
/** Same margin as the prompt's own budget: a prompt this large means the estimate was off. */
const CONTEXT_WARNING_MARGIN = 512;
/** Facts cited this recently stay in the prompt, so a follow-up can refer to them. */
const RECENT_TURNS = 6;

/** Saved and ready to stream: the controller opens the SSE response only after this succeeds. */
export interface StartedChat {
  jobId: string;
  userMessage: ChatMessage;
  assistantMessageId: string;
  prompt: LlmChatMessage[];
  /** The fact labels this prompt offered (F1 → fact id); the saved answer cites the ids. */
  labels: Map<string, string>;
}

interface Outcome {
  content: string;
  status: ChatMessageStatus;
  error: string | null;
  call: Omit<LlmUsage, 'model'> & { model?: string; outcome: string; detail?: string };
}

/**
 * One conversation per job. `start` validates and saves the question with an empty answer;
 * `stream` runs the model and saves the answer however it ends (done, error, stopped).
 */
@Injectable()
export class ChatService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ChatService.name);
  /** Users with an answer being written. The api is one process, so memory is enough. */
  private readonly busy = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly gate: GpuGate,
    private readonly worker: AiWorker,
    private readonly config: ConfigService<Env, true>,
    private readonly facts: FactsService,
  ) {}

  /** An answer cut off by a crash or restart is kept as stopped, never left "in progress". */
  async onApplicationBootstrap(): Promise<void> {
    const { count } = await this.prisma.chatMessage.updateMany({
      where: { status: 'STREAMING' },
      data: { status: 'STOPPED' },
    });
    if (count > 0) this.logger.log(`Marked ${count} interrupted chat answer(s) as stopped`);
  }

  async list(userId: string, jobId: string): Promise<ChatMessage[]> {
    await this.ownedJob(userId, jobId);
    const rows = await this.prisma.chatMessage.findMany({
      where: { jobId, userId },
      orderBy: { createdAt: 'asc' },
      include: { llmCall: true },
    });
    return rows.map(toChatMessageDto);
  }

  async clear(userId: string, jobId: string): Promise<void> {
    await this.ownedJob(userId, jobId);
    await this.prisma.chatMessage.deleteMany({ where: { jobId, userId } });
  }

  async start(userId: string, jobId: string, content: string): Promise<StartedChat> {
    // Checked and set before any await, so two requests at once cannot both get through.
    if (this.busy.has(userId)) throw new ConflictException(BUSY);
    this.busy.add(userId);
    try {
      const job = await this.ownedJob(userId, jobId);
      const [history, facts] = await Promise.all([
        this.prisma.chatMessage.findMany({
          where: { jobId: job.id, userId },
          orderBy: { createdAt: 'asc' },
          select: { role: true, content: true, status: true },
        }),
        this.facts.forPrompt(userId),
      ]);
      const stored = jobExtractionSchema.safeParse(job.extraction);
      const extraction = stored.success ? stored.data : null;
      const context = {
        title: job.title,
        company: job.company,
        rawText: job.rawText,
        extraction,
      };
      const numCtx = this.config.get('OLLAMA_NUM_CTX', { infer: true });
      const numPredict = this.config.get('CHAT_NUM_PREDICT', { infer: true });

      // Facts that fit the job's skills (newest first without an analysis), keeping the ones
      // the conversation cited lately. Saved answers cite ids; this prompt shows labels.
      const skills = extraction
        ? [...extraction.requiredSkills, ...extraction.preferredSkills]
        : [];
      const recent = new Set(history.slice(-RECENT_TURNS).flatMap((t) => citedFactIds(t.content)));
      const chosen = selectFacts(
        facts,
        skills,
        chatFactBudget({ job: context, content, numCtx, numPredict }),
        recent,
      );
      const labels = new Map(chosen.map((fact) => [fact.label, fact.id]));
      const labelOfId = new Map(chosen.map((fact) => [fact.id, fact.label]));

      let prompt: LlmChatMessage[];
      try {
        prompt = buildChatPrompt({
          job: context,
          facts: chosen,
          history: history.map((turn) => ({
            ...turn,
            content: labelCitations(turn.content, labelOfId),
          })),
          content,
          numCtx,
          numPredict,
        });
      } catch (error) {
        if (error instanceof ChatTooLongError) throw new BadRequestException([error.message]);
        throw error;
      }

      // Explicit times keep the question before its answer when both are saved in the same ms.
      const now = Date.now();
      const [question, answer] = await this.prisma.$transaction([
        this.prisma.chatMessage.create({
          data: { jobId: job.id, userId, role: 'USER', content, createdAt: new Date(now) },
          include: { llmCall: true },
        }),
        this.prisma.chatMessage.create({
          data: {
            jobId: job.id,
            userId,
            role: 'ASSISTANT',
            content: '',
            status: 'STREAMING',
            createdAt: new Date(now + 1),
          },
        }),
      ]);
      return {
        jobId: job.id,
        userMessage: toChatMessageDto(question),
        assistantMessageId: answer.id,
        prompt,
        labels,
      };
    } catch (error) {
      this.busy.delete(userId);
      throw error;
    }
  }

  /** Runs the model for a started chat. Never throws: every ending is saved and reported. */
  async stream(
    userId: string,
    started: StartedChat,
    signal: AbortSignal,
    emit: (event: ChatStreamEvent) => void,
  ): Promise<void> {
    const startedAt = Date.now();
    let text = '';
    this.gate.chatStarted();
    try {
      if (this.worker.running) emit({ type: 'waiting' });
      try {
        let usage: LlmUsage | null = null;
        for await (const chunk of this.llm.chat(started.prompt, signal)) {
          if (chunk.type === 'delta') {
            text += chunk.text;
            emit({ type: 'delta', text: chunk.text });
          } else {
            usage = chunk.usage;
          }
        }
        if (!usage) throw new Error('The model ended the answer without usage');

        const message = await this.finish(userId, started, {
          content: text,
          status: 'DONE',
          error: null,
          call: { ...usage, outcome: 'ok' },
        });
        emit(message ? { type: 'done', message } : { type: 'error', message: NOT_SAVED });
        this.warnIfContextFull(usage);
      } catch (error) {
        const durationMs = Date.now() - startedAt;
        const unknown = { promptTokens: null, outputTokens: null, durationMs };
        if (signal.aborted) {
          // Stopped by the user (or the tab closed): keep what was written, nobody is listening.
          await this.finish(userId, started, {
            content: text,
            status: 'STOPPED',
            error: null,
            call: { ...unknown, outcome: 'stopped' },
          });
          return;
        }
        const llmError = error instanceof LlmError ? error : null;
        if (!llmError) this.logger.error(`Chat answer failed: ${String(error)}`);
        const userMessage = llmError?.userMessage ?? UNEXPECTED;
        await this.finish(userId, started, {
          content: text,
          status: text ? 'STOPPED' : 'FAILED',
          error: userMessage,
          call: {
            ...unknown,
            outcome: llmError?.outcome ?? 'error',
            detail: error instanceof Error ? error.message : String(error),
          },
        });
        emit({ type: 'error', message: userMessage });
      }
    } finally {
      this.busy.delete(userId);
      this.gate.chatEnded();
    }
  }

  /**
   * Saves the answer (its citations resolved to fact ids) and its LlmCall together. The job (and so the message) may have been
   * deleted meanwhile: then only the LlmCall is kept, without a job. Returns null when the
   * message is gone or could not be saved.
   */
  private async finish(
    userId: string,
    started: StartedChat,
    outcome: Outcome,
  ): Promise<ChatMessage | null> {
    const callData = (jobId: string | null) => ({
      userId,
      jobId,
      purpose: PURPOSE,
      model: outcome.call.model ?? this.config.get('OLLAMA_MODEL', { infer: true }),
      promptTokens: outcome.call.promptTokens,
      outputTokens: outcome.call.outputTokens,
      durationMs: outcome.call.durationMs,
      outcome: outcome.call.outcome,
      error: outcome.call.detail?.slice(0, 2_000) ?? null,
    });
    try {
      return await this.prisma.$transaction(async (tx) => {
        const message = await tx.chatMessage.findUnique({
          where: { id: started.assistantMessageId },
          select: { id: true },
        });
        const call = await tx.llmCall.create({
          data: callData(message ? started.jobId : null),
        });
        if (!message) return null;
        const row = await tx.chatMessage.update({
          where: { id: message.id },
          data: {
            // Labels mean something only inside this prompt: store the facts' ids instead.
            content: resolveCitations(outcome.content, started.labels),
            status: outcome.status,
            error: outcome.error,
            llmCallId: call.id,
          },
          include: { llmCall: true },
        });
        return toChatMessageDto(row);
      });
    } catch (error) {
      // Most likely the job was deleted between the check and the save: keep the usage anyway.
      this.logger.warn(
        `Could not save chat answer ${started.assistantMessageId}: ${String(error)}`,
      );
      await this.prisma.llmCall.create({ data: callData(null) }).catch(() => undefined);
      return null;
    }
  }

  private warnIfContextFull(usage: LlmUsage): void {
    const numCtx = this.config.get('OLLAMA_NUM_CTX', { infer: true });
    if ((usage.promptTokens ?? 0) >= numCtx - CONTEXT_WARNING_MARGIN) {
      this.logger.warn(
        `Chat prompt used ${usage.promptTokens} of ${numCtx} tokens: the size estimate was off`,
      );
    }
  }

  private async ownedJob(userId: string, jobId: string) {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, userId } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
