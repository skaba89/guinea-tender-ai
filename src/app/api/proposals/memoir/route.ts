import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {withCompanyScope} from '@/lib/tenant-scope';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {memoirSectionKinds,compileTechnicalMemoir,exportTechnicalMemoir,reviseTechnicalMemoir,validateTechnicalMemoir,MemoirInputError} from '@/lib/technical-memoir';

const id=z.string().trim().min(1).max(200);
const kind=z.enum(memoirSectionKinds);
const schema=z.object({
 companyId:id,
 requirements:z.array(z.object({id,title:z.string().trim().min(1).max(500),kind,contentIds:z.array(id).max(30)}).strict()).min(1).max(300),
 edits:z.array(z.object({sectionId:id,version:z.number().int().positive().max(50),previousVersion:z.number().int().positive().max(49),editedBody:z.string().max(20000),editorId:id}).strict()).max(300).optional(),
 validation:z.object({reviewerId:z.string().max(200),acceptUnverifiedSectionIds:z.array(id).max(300)}).strict().optional(),
}).strict().refine(value=>new Set(value.requirements.map(requirement=>requirement.id)).size===value.requirements.length&&new Set(value.requirements.flatMap(requirement=>requirement.contentIds)).size<=500&&new Set((value.edits??[]).map(edit=>edit.sectionId)).size===(value.edits??[]).length);

const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});

function rejectsFetchSite(request:NextRequest){
 const site=request.headers.get('sec-fetch-site');
 if(site===null)return false;
 const normalized=site.trim().toLowerCase();
 return normalized!=='same-origin'&&normalized!=='none';
}

function invalidMemoir(error:unknown){
 return error instanceof MemoirInputError||(error instanceof Error&&(error.message==='Duplicate or invalid content'||error.message==='Invalid requirement'));
}

// Deterministic compile from approved company knowledge. No model call and no document renderer.
export async function POST(request:NextRequest){
 try{
  if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
  if(rejectsFetchSite(request))return reply({error:'Forbidden'},403);
  const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
  const parsed=schema.safeParse(await readBoundedJson(request,512*1024));if(!parsed.success)return reply({error:'Invalid memoir'},400);
  const value=parsed.data;
  if(!await authorizeCompany(db,session.userId,value.companyId,'bid:write'))return reply({error:'Forbidden'},403);
  for(const edit of value.edits??[]){if(edit.editorId!==session.userId)return reply({error:'Forbidden'},403)}
  if(value.validation){
   const reviewerId=value.validation.reviewerId.trim();
   if(!reviewerId)return reply({error:'Invalid memoir'},400);
   if(reviewerId!==session.userId)return reply({error:'Forbidden'},403);
  }
  const contentIds=[...new Set(value.requirements.flatMap(requirement=>requirement.contentIds))];
  const library=contentIds.length===0?[]:await withCompanyScope(db,value.companyId,tx=>tx.knowledgeContent.findMany({where:{companyId:value.companyId,id:{in:contentIds},approved:true},select:{id:true,text:true,approved:true}}));
  let memoir=compileTechnicalMemoir(value.requirements,library);
  for(const edit of value.edits??[])memoir=reviseTechnicalMemoir(memoir,edit.sectionId,{version:edit.version,previousVersion:edit.previousVersion,editedBody:edit.editedBody,editorId:edit.editorId});
  if(value.validation)memoir=validateTechnicalMemoir(memoir,{reviewerId:value.validation.reviewerId,acceptUnverifiedSectionIds:value.validation.acceptUnverifiedSectionIds});
  return reply(exportTechnicalMemoir(memoir));
 }catch(error){
  if(error instanceof RequestBodyError)return reply({error:error.message},error.status);
  if(invalidMemoir(error))return reply({error:'Invalid memoir'},400);
  return reply({error:'Memoir unavailable'},500);
 }
}
