import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {searchApprovedKnowledge} from '@/lib/knowledge-search';
const schema=z.object({companyId:z.string().trim().min(1).max(200),query:z.string().trim().min(3).max(1000),limit:z.number().int().min(1).max(30).default(10)}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const input=schema.safeParse(await readBoundedJson(request,8192));if(!input.success)return reply({error:'Invalid search'},400);
 if(!await authorizeCompany(db,session.userId,input.data.companyId,'company:read'))return reply({error:'Forbidden'},403);
 const matches=await searchApprovedKnowledge(db,input.data.companyId,input.data.query,input.data.limit);
 return reply({matches:matches.map(m=>({id:m.item.id,title:m.item.title,excerpt:m.item.text.slice(0,1000),score:m.score})),method:'lexical',requiresHumanReview:true});
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Search unavailable'},500)}
}
