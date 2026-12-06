import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { authorizeCompany } from '@/lib/company-authorization';
import { readBoundedJson,RequestBodyError } from '@/lib/bounded-json';
import { previewSchema,previewBid } from '@/lib/bid-preview';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);
 if(!session)return reply({error:'Unauthorized'},401);
 const parsed=previewSchema.safeParse(await readBoundedJson(request,512*1024));
 if(!parsed.success)return reply({error:'Invalid bid preview'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 try{return reply(previewBid(parsed.data))}catch{return reply({error:'Invalid bid inputs'},400)}
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Unable to preview bid'},500)}
}
