import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { healthResponseSchema } from '@jobhunt/shared';
import request from 'supertest';
import { App } from 'supertest/types';
import { configureApp } from '../src/app.setup';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('GET /api/health (e2e)', () => {
  let app: INestApplication<App>;
  const queryRaw = jest.fn();

  beforeEach(async () => {
    queryRaw.mockReset();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({
        $queryRaw: queryRaw,
        $disconnect: jest.fn(),
        // startup recovery: the worker re-queues interrupted jobs, chat stops cut-off answers
        job: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
        chatMessage: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      })
      .compile();

    app = configureApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('returns 200 with a body that matches the shared schema', async () => {
    queryRaw.mockResolvedValue([{ ok: 1 }]);

    const res = await request(app.getHttpServer()).get('/api/health').expect(200);

    expect(healthResponseSchema.parse(res.body)).toEqual({ status: 'ok', db: 'up' });
  });

  it('returns 503 when the database is down', async () => {
    queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED'));

    const res = await request(app.getHttpServer()).get('/api/health').expect(503);

    expect(healthResponseSchema.parse(res.body)).toEqual({ status: 'error', db: 'down' });
  });
});
