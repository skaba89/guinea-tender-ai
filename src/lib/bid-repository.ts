import {tenderObservationSchema} from './tender-observation';
import type {PrismaClient} from '@prisma/client';
import {withCompanyScope} from './tenant-scope';
import {z} from 'zod';
import {authorizeCompany} from './company-authorization';
const input=z.object({companyId:z.string().trim().min(1).max(200),title:z.string().trim().min(1).max(500),observationId:z.string().trim().min(1).max(200)}).strict();
export class NoticeUnavailableError extends Error {}
export async function createBidDraft(db:PrismaClient,userId:string,raw:unknown){
 const data=input.parse(raw);
 if(!await authorizeCompany(db,userId,data.companyId,'bid:write'))throw Error('Forbidden');
 const notice=await db.tenderObservationVersion.findUnique({where:{id:data.observationId},select:{id:true,provenance:true,identity:true,payloadJson:true}});
 if(!notice||notice.provenance!=='verified_source')throw new NoticeUnavailableError('Verified notice required');
 const latest=await db.tenderObservationVersion.findFirst({where:{identity:notice.identity,provenance:'verified_source'},orderBy:[{fetchedAt:'desc'},{id:'desc'}],select:{id:true}});
 let parsed;try{parsed=tenderObservationSchema.parse(JSON.parse(notice.payloadJson))}catch{throw new NoticeUnavailableError('Invalid notice')}
 if(latest?.id!==notice.id||parsed.provenance!=='verified_source'||parsed.status!=='open'||!parsed.deadlineAt||Date.parse(parsed.deadlineAt)<=Date.now())throw new NoticeUnavailableError('Notice not currently open');
 return withCompanyScope(db,data.companyId,tx=>tx.bidDraft.create({data:{...data,createdBy:userId}}));
}
export async function listBidDrafts(db:PrismaClient,userId:string,companyId:string){
 if(!await authorizeCompany(db,userId,companyId,'company:read'))throw Error('Forbidden');
 return withCompanyScope(db,companyId,tx=>tx.bidDraft.findMany({where:{companyId},orderBy:{updatedAt:'desc'},take:100}));
}
