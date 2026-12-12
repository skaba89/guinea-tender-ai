import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {withCompanyScope} from '@/lib/tenant-scope';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
const id=z.string().trim().min(1).max(200);
const schema=z.object({companyId:id,draftId:id,action:z.enum(['request_review','approve','return_to_draft'])}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,8192));if(!parsed.success)return reply({error:'Invalid review'},400);
 const v=parsed.data,requestReview=v.action==='request_review';
 if(!await authorizeCompany(db,session.userId,v.companyId,requestReview?'bid:write':'bid:approve'))return reply({error:'Forbidden'},403);
 const next=requestReview?'in_review':v.action==='approve'?'approved':'drafting';
 const changed=await withCompanyScope(db,v.companyId,tx=>tx.bidDraft.updateMany({where:{id:v.draftId,companyId:v.companyId,stage:requestReview?'drafting':'in_review',...(requestReview?{}:{createdBy:{not:session.userId}})},data:{stage:next}}));
 if(changed.count!==1)return reply({error:'Review transition unavailable'},409);
 return reply({stage:next,submissionAuthorized:false});
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Review unavailable'},500)}
}
