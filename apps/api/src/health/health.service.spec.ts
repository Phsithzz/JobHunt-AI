import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { HealthService } from './health.service';

describe('HealthService', () => {
  async function createService(queryRaw: jest.Mock): Promise<HealthService> {
    const moduleRef = await Test.createTestingModule({
      providers: [HealthService, { provide: PrismaService, useValue: { $queryRaw: queryRaw } }],
    }).compile();
    return moduleRef.get(HealthService);
  }

  it('reports ok when the database answers', async () => {
    const service = await createService(jest.fn().mockResolvedValue([{ ok: 1 }]));

    await expect(service.check()).resolves.toEqual({ status: 'ok', db: 'up' });
  });

  it('reports error instead of throwing when the database query fails', async () => {
    const service = await createService(
      jest.fn().mockRejectedValue(new Error('connect ECONNREFUSED')),
    );

    await expect(service.check()).resolves.toEqual({ status: 'error', db: 'down' });
  });
});
