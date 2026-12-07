import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {summarizeDaoCompliance} from '@/lib/dao-compliance-summary';
const schema=z.object({companyId:z.string().trim().min(1).max(200),pages:z.array(z.object({page:z.number().int().positive(),text:z.string().min(1).max(20000)}).strict()).min(1).max(300),outputs:z.array(z.string().max(500000)).min(1).max(100)}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,4*1024*1024));if(!parsed.success)return reply({error:'Invalid review'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 try{return reply({...summarizeDaoCompliance(parsed.data.pages,parsed.data.outputs),mode:'unverified_preview'})}catch{return reply({error:'Unverified requirements'},422)}
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Review unavailable'},500)}
}
