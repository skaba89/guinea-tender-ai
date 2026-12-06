import type {PrismaClient} from '@prisma/client';
import {z} from 'zod';
import {authorizeCompany} from './company-authorization';
const input=z.object({companyId:z.string().trim().min(1).max(200),title:z.string().trim().min(1).max(500),observationId:z.string().trim().min(1).max(200)}).strict();
export async function createBidDraft(db:PrismaClient,userId:string,raw:unknown){
 const data=input.parse(raw);
 if(!await authorizeCompany(db,userId,data.companyId,'bid:write'))throw Error('Forbidden');
 const notice=await db.tenderObservationVersion.findUnique({where:{id:data.observationId},select:{id:true,provenance:true}});
 if(!notice||notice.provenance!=='verified_source')throw Error('Verified notice required');
 return db.bidDraft.create({data:{...data,createdBy:userId}});
}
export async function listBidDrafts(db:PrismaClient,userId:string,companyId:string){
 if(!await authorizeCompany(db,userId,companyId,'company:read'))throw Error('Forbidden');
 return db.bidDraft.findMany({where:{companyId},orderBy:{updatedAt:'desc'},take:100});
}
