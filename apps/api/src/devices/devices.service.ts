import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/** The most phones one user keeps registered; registering another drops the least recently seen. */
export const MAX_DEVICES_PER_USER = 10;

@Injectable()
export class DevicesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Registers (or re-registers) a phone for the user; the token leaves any other user. */
  async register(userId: string, token: string): Promise<void> {
    const now = new Date();
    await this.prisma.deviceToken.upsert({
      where: { token },
      create: { userId, token, lastSeenAt: now },
      update: { userId, lastSeenAt: now },
    });
    const extra = await this.prisma.deviceToken.findMany({
      where: { userId },
      orderBy: { lastSeenAt: 'desc' },
      skip: MAX_DEVICES_PER_USER,
      select: { id: true },
    });
    if (extra.length > 0) {
      await this.prisma.deviceToken.deleteMany({
        where: { id: { in: extra.map((row) => row.id) } },
      });
    }
  }

  /** Forgets the phone if it is the user's; someone else's token is left alone, silently. */
  async unregister(userId: string, token: string): Promise<void> {
    await this.prisma.deviceToken.deleteMany({ where: { userId, token } });
  }

  async tokensFor(userId: string): Promise<string[]> {
    const rows = await this.prisma.deviceToken.findMany({
      where: { userId },
      select: { token: true },
    });
    return rows.map((row) => row.token);
  }

  /** Drops tokens FCM says are gone for good (app uninstalled, token rotated). */
  async removeTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) return;
    await this.prisma.deviceToken.deleteMany({ where: { token: { in: tokens } } });
  }
}
