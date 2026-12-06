import { z } from 'zod';
import { tenderObservationSchema,observationKey,type TenderObservation } from './tender-observation';
const feedSchema=z.object({items:z.array(z.object({reference:z.string(),title:z.string(),issuer:z.string(),url:z.string(),publishedAt:z.string().nullable(),deadlineAt:z.string().nullable(),status:z.enum(['open','closed','cancelled','unknown'])}).strict()).max(500)}).strict();
export function normalizeSourceFeed(payload:unknown,source:{id:string;origin:string;country:string;provenance:'verified_source'|'demo'},fetchedAt:string){
 const origin=new URL(source.origin);
 if(origin.protocol!=='https:'||origin.username||origin.password)throw new Error('Invalid configured source');
 const feed=feedSchema.parse(payload),records:TenderObservation[]=[],seen=new Set<string>();
 for(const item of feed.items){
  const url=new URL(item.url,origin);
  if(url.origin!==origin.origin||url.username||url.password)throw new Error('Unapproved source URL');
  const record=tenderObservationSchema.parse({sourceId:source.id,externalReference:item.reference,title:item.title,issuer:item.issuer,sourceUrl:url.href,country:source.country,fetchedAt,publishedAt:item.publishedAt,deadlineAt:item.deadlineAt,status:item.status,provenance:source.provenance});
  const key=observationKey(record);if(seen.has(key))throw new Error('Duplicate source reference');seen.add(key);records.push(record);
 }
 return records;
}
