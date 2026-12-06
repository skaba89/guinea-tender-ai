import { NextRequest,NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { createCompanyForUser,listCompaniesForUser } from '@/lib/company-repository';
import { readBoundedJson,RequestBodyError } from '@/lib/bounded-json';
export const dynamic='force-dynamic';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(request:NextRequest){
 try{
  const session=await resolveRequestSession(db,request);
  if(!session)return reply({error:'Unauthorized'},401);
  return reply(await listCompaniesForUser(db,session.userId));
 }catch{return reply({error:'Unable to list companies'},500)}
}
export async function POST(request:NextRequest){
 try{
  if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
  const session=await resolveRequestSession(db,request);
  if(!session)return reply({error:'Unauthorized'},401);
  const input=await readBoundedJson(request);
  return reply(await createCompanyForUser(db,session.userId,input),201);
 }catch(e){
  if(e instanceof RequestBodyError)return reply({error:e.message},e.status);
  if(e instanceof ZodError)return reply({error:'Invalid company profile'},400);
  return reply({error:'Unable to create company'},500);
 }
}
