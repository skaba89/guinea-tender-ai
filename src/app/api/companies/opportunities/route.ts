import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { authorizeCompany } from '@/lib/company-authorization';
import { getRankedOpportunities } from '@/lib/ranked-opportunities';
export const dynamic='force-dynamic';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:NextRequest){
 try{
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const companyId=request.nextUrl.searchParams.get('companyId');
 if(!companyId?.trim()||companyId.length>200)return reply({error:'Invalid company'},400);
 if(!await authorizeCompany(db,session.userId,companyId,'company:read'))return reply({error:'Forbidden'},403);
 return reply(await getRankedOpportunities(db,companyId));
 }catch{return reply({error:'Unable to rank opportunities'},500)}
}
