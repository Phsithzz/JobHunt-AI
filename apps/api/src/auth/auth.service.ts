import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { LoginInput, RegisterInput, User } from '@jobhunt/shared';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordHasher } from './password-hasher';

const publicUser = { id: true, email: true } as const;

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

@Injectable()
export class AuthService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
  ) {}

  async register({ email, password }: RegisterInput): Promise<User> {
    const passwordHash = await this.hasher.hash(password);
    try {
      return await this.prisma.user.create({ data: { email, passwordHash }, select: publicUser });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Email already registered');
      throw error;
    }
  }

  async login({ email, password }: LoginInput): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Hash even for an unknown email, so the response time does not reveal which emails exist.
    const stored = user?.passwordHash ?? (await this.getDummyHash());
    const valid = await this.hasher.verify(password, stored);
    if (!user || !valid) throw new UnauthorizedException('Invalid email or password');
    return { id: user.id, email: user.email };
  }

  findUser(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id }, select: publicUser });
  }

  private getDummyHash(): Promise<string> {
    return (this.dummyHash ??= this.hasher.hash('timing-equaliser-not-a-real-password'));
  }
}
