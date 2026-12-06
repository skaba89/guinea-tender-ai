import {reserveCompanyUsage} from '@/lib/usage-reservation';
import { NextRequest,NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { resolveRequestSession } from '@/lib/session-http';
import { authorizeCompany } from '@/lib/company-authorization';
import { readBoundedJson,RequestBodyError } from '@/lib/bounded-json';
import { proposalRequestSchema } from '@/lib/proposal-request';
import { compileCompanyProposal } from '@/lib/knowledge-repository';
import { renderProposalDocument } from '@/lib/proposal-document';
import { buildDraftPackage } from '@/lib/draft-package';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=proposalRequestSchema.safeParse(await readBoundedJson(request,512*1024));if(!parsed.success)return reply({error:'Invalid export request'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 const quota=await reserveCompanyUsage(db,parsed.data.companyId,'monthlyExports');
 if(!quota.allowed)return reply({error:'Feature quota unavailable'},quota.reason==='quota_exhausted'?429:403);
 const draft=await compileCompanyProposal(db,parsed.data.companyId,parsed.data.requirements);
 const html=renderProposalDocument('Dossier de candidature — brouillon',draft);
 const zip=buildDraftPackage([{name:'proposal.html',content:Buffer.from(html,'utf8')}]);
 return new NextResponse(new Uint8Array(zip),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="tender360-draft.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Export unavailable'},500)}
}
