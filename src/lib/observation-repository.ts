import type { PrismaClient } from '@prisma/client';
import { createHash } from 'node:crypto';
import { tenderObservationSchema,observationKey } from './tender-observation';
// Trusted ingestion worker only; provenance is supplied by verified source configuration.
export async function storeTenderObservation(db:PrismaClient,input:unknown){
 const record=tenderObservationSchema.parse(input);
 const {fetchedAt,...stable}=record;
 const fingerprint=createHash('sha256').update(JSON.stringify(stable)).digest('hex');
 const identity=observationKey(record);
 return db.tenderObservationVersion.upsert({where:{identity_fingerprint:{identity,fingerprint}},create:{identity,fingerprint,sourceId:record.sourceId,externalReference:record.externalReference,provenance:record.provenance,payloadJson:JSON.stringify(record),fetchedAt:new Date(fetchedAt)},update:{}});
}
