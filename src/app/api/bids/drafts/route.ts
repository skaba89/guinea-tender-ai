import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {createBidDraft,listBidDrafts,NoticeUnavailableError} from '@/lib/bid-repository';
const id=z.string().trim().min(1).max(200);
const schema=z.object({companyId:id,title:z.string().trim().min(1).max(500),observationId:id}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 try{const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const company=id.safeParse(request.nextUrl.searchParams.get('companyId'));if(!company.success)return reply({error:'Invalid company'},400);
 if(!await authorizeCompany(db,session.userId,company.data,'company:read'))return reply({error:'Forbidden'},403);
 return reply(await listBidDrafts(db,session.userId,company.data));
 }catch{return reply({error:'Unable to list drafts'},500)}
}
export async function POST(request:NextRequest){
 try{if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,8192));if(!parsed.success)return reply({error:'Invalid draft'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 const notice=await db.tenderObservationVersion.findUnique({where:{id:parsed.data.observationId},select:{provenance:true}});
 if(notice?.provenance!=='verified_source')return reply({error:'Verified notice required'},400);
 return reply(await createBidDraft(db,session.userId,parsed.data),201);
 }catch(e){if(e instanceof NoticeUnavailableError)return reply({error:'Notice not currently available'},409);if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Unable to create draft'},500)}
}
