import type { PrismaClient } from '@prisma/client';
import { normalizeSourceFeed } from './source-feed';
import { storeTenderObservation } from './observation-repository';
type SourceConfig=Parameters<typeof normalizeSourceFeed>[1];
// Trusted worker entrypoint. No public API, live scheduler or source-specific mapping.
export async function ingestStructuredFeed(db:PrismaClient,payload:unknown,source:SourceConfig,fetchedAt:string){
 const records=normalizeSourceFeed(payload,source,fetchedAt);
 let stored=0;
 for(const record of records){await storeTenderObservation(db,record);stored++}
 return {sourceId:source.id,fetchedAt,processed:stored,provenance:source.provenance};
}
