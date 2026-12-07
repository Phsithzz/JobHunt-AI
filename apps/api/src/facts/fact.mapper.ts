import type { Fact } from '@jobhunt/shared';
import type { EvidenceFact } from '../generated/prisma/client';

/** The api's view of a fact: ISO dates, no owner id. */
export function toFactDto(fact: EvidenceFact): Fact {
  return {
    id: fact.id,
    project: fact.project,
    statement: fact.statement,
    source: fact.source,
    tags: fact.tags,
    createdAt: fact.createdAt.toISOString(),
    updatedAt: fact.updatedAt.toISOString(),
  };
}
