import { Injectable, NotFoundException } from '@nestjs/common';
import type { CreateFactInput, Fact, UpdateFactInput } from '@jobhunt/shared';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { toFactDto } from './fact.mapper';
import type { FactForPrompt } from './select-facts';

/**
 * The user's evidence facts. Every query is scoped to the owner, so another user's fact behaves
 * exactly like a missing one. Every write also stamps `User.factsChangedAt` in the same
 * transaction: a match made before that stamp is out of date.
 */
@Injectable()
export class FactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(userId: string): Promise<Fact[]> {
    const facts = await this.prisma.evidenceFact.findMany({
      where: { userId },
      orderBy: [{ project: 'asc' }, { createdAt: 'desc' }],
    });
    return facts.map(toFactDto);
  }

  /** Every fact of the user, in the shape a prompt needs (see selectFacts). */
  forPrompt(userId: string): Promise<FactForPrompt[]> {
    return this.prisma.evidenceFact.findMany({
      where: { userId },
      select: { id: true, project: true, statement: true, tags: true, updatedAt: true },
    });
  }

  create(userId: string, input: CreateFactInput): Promise<Fact> {
    return this.prisma.$transaction(async (tx) => {
      const fact = await tx.evidenceFact.create({ data: { ...input, userId } });
      await this.touch(tx, userId);
      return toFactDto(fact);
    });
  }

  update(userId: string, id: string, input: UpdateFactInput): Promise<Fact> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.evidenceFact.updateMany({ where: { id, userId }, data: input });
      if (count === 0) throw new NotFoundException('Fact not found');
      await this.touch(tx, userId);
      return toFactDto(await tx.evidenceFact.findUniqueOrThrow({ where: { id } }));
    });
  }

  remove(userId: string, id: string): Promise<void> {
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.evidenceFact.deleteMany({ where: { id, userId } });
      if (count === 0) throw new NotFoundException('Fact not found');
      await this.touch(tx, userId);
    });
  }

  private async touch(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.user.update({ where: { id: userId }, data: { factsChangedAt: new Date() } });
  }
}
