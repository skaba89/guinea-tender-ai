import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { authorizeCompany } from '@/lib/company-authorization';
import { readBoundedJson,RequestBodyError } from '@/lib/bounded-json';
import { compileCompanyProposal } from '@/lib/knowledge-repository';
import { proposalRequestSchema } from '@/lib/proposal-request';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=proposalRequestSchema.safeParse(await readBoundedJson(request,512*1024));if(!parsed.success)return reply({error:'Invalid proposal request'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 return reply(await compileCompanyProposal(db,parsed.data.companyId,parsed.data.requirements));
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Unable to compile proposal'},500)}
}
