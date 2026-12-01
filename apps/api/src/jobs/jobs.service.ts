import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CreateJobInput, Job, JobStatus, UpdateJobInput } from '@jobhunt/shared';
import type { Job as JobRow } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toJobDto } from './job.mapper';

/** Every query is scoped to the owner, so another user's job behaves exactly like a missing one. */
@Injectable()
export class JobsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string, status?: JobStatus): Promise<Job[]> {
    const jobs = await this.prisma.job.findMany({
      where: { userId, ...(status && { status }) },
      orderBy: { updatedAt: 'desc' },
    });
    return jobs.map(toJobDto);
  }

  async get(userId: string, id: string): Promise<Job> {
    return toJobDto(await this.findOwned(userId, id));
  }

  async create(userId: string, input: CreateJobInput): Promise<Job> {
    const now = new Date();
    // A job saved with its post is analysed in the background (see ExtractionWorker).
    const queue = input.rawText.trim() !== '';
    const job = await this.prisma.job.create({
      data: {
        ...input,
        userId,
        appliedAt: input.status === 'SAVED' ? null : now,
        ...(queue && { extractionStatus: 'QUEUED', extractionQueuedAt: now }),
      },
    });
    return toJobDto(job);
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
      throw new BadRequestException([
        'rawText: Paste the job post, or fill in the title and company',
      ]);
    }

    // appliedAt records when the user first applied; later moves keep it.
    const leavesSaved = input.status !== undefined && input.status !== 'SAVED';
    const appliedAt = current.appliedAt === null && leavesSaved ? new Date() : undefined;

    const job = await this.prisma.job.update({
      where: { id: current.id },
      data: { ...input, ...(appliedAt && { appliedAt }) },
    });
    return toJobDto(job);
  }

  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.job.deleteMany({ where: { id, userId } });
    if (count === 0) throw new NotFoundException('Job not found');
  }

  private async findOwned(userId: string, id: string): Promise<JobRow> {
    const job = await this.prisma.job.findFirst({ where: { id, userId } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
