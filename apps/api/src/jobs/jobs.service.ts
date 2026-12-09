import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import {
  MAX_NOTES_CHARS,
  type CreateJobInput,
  type Job,
  type JobStatus,
  type UpdateJobInput,
} from '@jobhunt/shared';
import type { Job as JobRow } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AiWorker } from './ai-worker/ai.worker';
import { skillsToMatch } from '../match/match-refusal';
import { toJobDto } from './job.mapper';
import { noteLine } from './note-line';

const POST_OR_NAMES = 'rawText: Paste the job post, or fill in the title and company';
const NOTES_FULL = 'The notes are full (5,000 characters).';
// Appended notes are separated by a blank line.
const NOTE_GAP = '\n\n';

/** Every query is scoped to the owner, so another user's job behaves exactly like a missing one. */
@Injectable()
export class JobsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly worker: AiWorker,
  ) {}

  async list(userId: string, status?: JobStatus): Promise<Job[]> {
    const [jobs, factsChangedAt] = await Promise.all([
      this.prisma.job.findMany({
        where: { userId, ...(status && { status }) },
        orderBy: { updatedAt: 'desc' },
      }),
      this.factsChangedAt(userId),
    ]);
    return jobs.map((job) => toJobDto(job, factsChangedAt));
  }

  async get(userId: string, id: string): Promise<Job> {
    return this.toDto(userId, await this.findOwned(userId, id));
  }

  async create(userId: string, input: CreateJobInput): Promise<Job> {
    const now = new Date();
    // A job saved with its post is analysed in the background (see AiWorker).
    const queue = input.rawText.trim() !== '';
    const job = await this.prisma.job.create({
      data: {
        ...input,
        userId,
        appliedAt: input.status === 'SAVED' ? null : now,
        ...(queue && { extractionStatus: 'QUEUED', extractionQueuedAt: now }),
      },
    });
    if (queue) this.worker.notify();
    return this.toDto(userId, job);
  }

  /** Puts the job's post in the analysis queue. Already queued or running: nothing changes. */
  async queueExtraction(userId: string, id: string): Promise<Job> {
    const current = await this.findOwned(userId, id);
    if (current.rawText.trim() === '') throw new BadRequestException([POST_OR_NAMES]);
    if (current.extractionStatus === 'QUEUED' || current.extractionStatus === 'RUNNING') {
      return this.toDto(userId, current);
    }
    const job = await this.prisma.job.update({
      where: { id: current.id },
      data: { extractionStatus: 'QUEUED', extractionQueuedAt: new Date(), extractionError: null },
    });
    this.worker.notify();
    return this.toDto(userId, job);
  }

  /**
   * Puts the job in the match queue. Refused with 400 until the post is analysed, the analysis
   * found skills and the user has facts. Already queued or running: nothing changes.
   */
  async queueMatch(userId: string, id: string): Promise<Job> {
    const current = await this.findOwned(userId, id);
    const factCount = await this.prisma.evidenceFact.count({ where: { userId } });
    const ready = skillsToMatch(current, factCount);
    if ('refusal' in ready) throw new BadRequestException([ready.refusal]);
    if (current.matchStatus === 'QUEUED' || current.matchStatus === 'RUNNING') {
      return this.toDto(userId, current);
    }
    const job = await this.prisma.job.update({
      where: { id: current.id },
      data: { matchStatus: 'QUEUED', matchQueuedAt: new Date(), matchError: null },
    });
    this.worker.notify();
    return this.toDto(userId, job);
  }

  async update(userId: string, id: string, input: UpdateJobInput): Promise<Job> {
    const current = await this.findOwned(userId, id);

    const salaryMin = input.salaryMin !== undefined ? input.salaryMin : current.salaryMin;
    const salaryMax = input.salaryMax !== undefined ? input.salaryMax : current.salaryMax;
    if (salaryMin != null && salaryMax != null && salaryMin > salaryMax) {
      // Same wording as the shared schema, with Nest's "field: " prefix.
      throw new BadRequestException(['salaryMax: Must not be lower than the starting salary']);
    }

    // Without its title or company a job is only identifiable by its post, so one must stay.
    const merged = { ...current, ...input };
    const missingNames = merged.title == null || merged.company == null;
    if (missingNames && merged.rawText.trim() === '') {
      throw new BadRequestException([POST_OR_NAMES]);
    }

    // appliedAt records when the user first applied; later moves keep it.
    const leavesSaved = input.status !== undefined && input.status !== 'SAVED';
    const appliedAt = current.appliedAt === null && leavesSaved ? new Date() : undefined;

    // A new interview time (or none) needs fresh reminders; the same time sent again (the web
    // form sends every field on each save) keeps the ones already sent.
    const interviewAt =
      input.interviewAt === undefined || input.interviewAt === null
        ? input.interviewAt
        : new Date(input.interviewAt);
    const interviewMoved =
      interviewAt !== undefined && interviewAt?.getTime() !== current.interviewAt?.getTime();

    const job = await this.prisma.job.update({
      where: { id: current.id },
      data: {
        ...input,
        interviewAt,
        ...(appliedAt && { appliedAt }),
        ...(interviewMoved && { remindedDayAt: null, remindedHourAt: null }),
      },
    });
    return this.toDto(userId, job);
  }

  /**
   * Adds one dated line to the job's notes, after a blank line. One UPDATE builds the new notes
   * from the row as it is at that moment, so an edit made in the web app after the job was read
   * is kept, and two appends never overwrite each other. `source` is the token's name, or null
   * for the web app.
   */
  async appendNote(userId: string, id: string, text: string, source: string | null): Promise<Job> {
    const line = noteLine(text, source, new Date());
    const updated = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "Job"
      SET "notes" = CASE WHEN coalesce("notes", '') = '' THEN ${line}::text
                         ELSE "notes" || ${NOTE_GAP}::text || ${line}::text END,
          "updatedAt" = now()
      WHERE "id" = ${id} AND "userId" = ${userId}
        AND char_length(CASE WHEN coalesce("notes", '') = '' THEN ${line}::text
                             ELSE "notes" || ${NOTE_GAP}::text || ${line}::text END)
            <= ${MAX_NOTES_CHARS}::int
      RETURNING "id"`;
    const job = await this.findOwned(userId, id); // 404 when the job is not the user's
    if (updated.length === 0) throw new BadRequestException([NOTES_FULL]);
    return this.toDto(userId, job);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.job.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundException('Job not found');
  }

  private async toDto(userId: string, job: JobRow): Promise<Job> {
    return toJobDto(job, await this.factsChangedAt(userId));
  }

  /** When the user last changed a fact: tells whether a stored match is out of date. */
  private async factsChangedAt(userId: string): Promise<Date | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { factsChangedAt: true },
    });
    return user?.factsChangedAt ?? null;
  }

  private async findOwned(userId: string, id: string): Promise<JobRow> {
    const job = await this.prisma.job.findFirst({ where: { id, userId } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
