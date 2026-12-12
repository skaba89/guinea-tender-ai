import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {withCompanyScope} from '@/lib/tenant-scope';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
const id=z.string().trim().min(1).max(200);
const schema=z.object({companyId:id,draftId:id,title:z.string().trim().min(1).max(500),baseUpdatedAt:z.iso.datetime({offset:true})}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,8192));if(!parsed.success)return reply({error:'Invalid synchronization'},400);
 const v=parsed.data;if(!await authorizeCompany(db,session.userId,v.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 const base=new Date(v.baseUpdatedAt);if(!Number.isFinite(base.getTime())||base.getTime()>Date.now())return reply({error:'Invalid version'},400);
 const next=new Date(Math.max(Date.now(),base.getTime()+1));
 const changed=await withCompanyScope(db,v.companyId,tx=>tx.bidDraft.updateMany({where:{id:v.draftId,companyId:v.companyId,stage:'drafting',updatedAt:base},data:{title:v.title,updatedAt:next}}));
 if(changed.count!==1)return reply({error:'Conflict or draft unavailable',requiresConflictReview:true},409);
 return reply({updatedAt:next.toISOString(),requiresConflictReview:false});
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Synchronization unavailable'},500)}
}
