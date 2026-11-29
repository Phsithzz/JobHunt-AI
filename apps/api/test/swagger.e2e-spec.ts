import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './support/test-app';

type SchemaObject = { $ref?: string; properties?: Record<string, unknown> };
type OpenApiDoc = {
  paths: Record<
    string,
    Record<string, { requestBody?: { content: Record<string, { schema: SchemaObject }> } }>
  >;
  components?: {
    schemas?: Record<string, SchemaObject>;
    securitySchemes?: Record<string, { type: string; in?: string; name?: string }>;
  };
};

describe('OpenAPI docs (e2e)', () => {
  let app: NestExpressApplication | undefined;

  afterEach(async () => {
    await app?.close();
  });

  it('docs list the auth and jobs routes', async () => {
    ({ app } = await createTestApp({ swagger: true }));

    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    const doc = res.body as OpenApiDoc;

    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/api/auth/register', '/api/jobs', '/api/jobs/{id}']),
    );

    let schema =
      doc.paths['/api/auth/register'].post.requestBody!.content['application/json'].schema;
    if (schema.$ref) schema = doc.components!.schemas![schema.$ref.split('/').pop()!];
    expect(Object.keys(schema.properties ?? {})).toEqual(
      expect.arrayContaining(['email', 'password']),
    );

    expect(Object.values(doc.components?.securitySchemes ?? {})).toContainEqual(
      expect.objectContaining({ type: 'apiKey', in: 'cookie', name: 'access_token' }),
    );
  });

  it('marks the private routes as needing the access cookie', async () => {
    ({ app } = await createTestApp({ swagger: true }));

    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    const paths = res.body.paths as Record<string, Record<string, { security?: unknown[] }>>;

    expect(paths['/api/jobs'].get.security).toContainEqual({ access_token: [] });
    expect(paths['/api/auth/me'].get.security).toContainEqual({ access_token: [] });
    expect(paths['/api/auth/login'].post.security).toBeUndefined();
  });

  it('docs are off unless asked for', async () => {
    ({ app } = await createTestApp());

    await request(app.getHttpServer()).get('/api/docs-json').expect(404);
  });
});
