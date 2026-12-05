import { z } from 'zod';
const id = z.string().trim().min(1).max(300);
const date = z.iso.datetime({offset:true});
const httpsUrl = z.url({protocol:/^https$/}).max(2048);
export const tenderObservationSchema = z.object({
  sourceId:id, externalReference:id, title:z.string().trim().min(1).max(1000),
  issuer:id, sourceUrl:httpsUrl, country:z.string().regex(/^[A-Z]{2}$/),
  fetchedAt:date, publishedAt:date.nullable(), deadlineAt:date.nullable(),
  status:z.enum(['open','closed','cancelled','unknown']),
  provenance:z.enum(['verified_source','demo']),
}).strict().refine(v=>!v.publishedAt || !v.deadlineAt || Date.parse(v.deadlineAt)>=Date.parse(v.publishedAt),{message:'Deadline precedes publication'});
export type TenderObservation = z.infer<typeof tenderObservationSchema>;
export function observationKey(v: TenderObservation) { return JSON.stringify([v.sourceId,v.externalReference]); }
