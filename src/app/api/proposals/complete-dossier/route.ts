import {reserveCompanyUsage} from '@/lib/usage-reservation';
import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {proposalRequestSchema} from '@/lib/proposal-request';
import {compileCompanyProposal} from '@/lib/knowledge-repository';
import {calculateQuotation} from '@/lib/quotation';
import {buildCompleteDossier} from '@/lib/complete-dossier';
const schema=z.object({proposal:proposalRequestSchema,currency:z.string().regex(/^[A-Z]{3}$/),lines:z.array(z.object({id:z.string().trim().min(1).max(200),quantity:z.number().int().positive(),unitPriceMinor:z.number().int().nonnegative()}).strict()).min(1).max(300)}).strict();
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,512*1024));if(!parsed.success)return reply({error:'Invalid dossier'},400);
 const {proposal,currency,lines}=parsed.data;
 if(!await authorizeCompany(db,session.userId,proposal.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 try{const q=calculateQuotation(currency,lines.map(l=>({...l,unitCostMinor:0})));if(q.revenueMinor>999999999999999||lines.some(l=>l.quantity>999999999999999||l.unitPriceMinor>999999999999999))throw Error('Excel precision limit')}catch{return reply({error:'Invalid quotation'},400)}
 const quota=await reserveCompanyUsage(db,proposal.companyId,'monthlyExports');
 if(!quota.allowed)return reply({error:'Feature quota unavailable'},quota.reason==='quota_exhausted'?429:403);
 const draft=await compileCompanyProposal(db,proposal.companyId,proposal.requirements);
 let zip:Buffer;try{zip=buildCompleteDossier(draft,currency,lines.map(l=>({...l,unitCostMinor:0})))}catch{return reply({error:'Invalid or oversized dossier'},400)}
 return new NextResponse(new Uint8Array(zip),{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="tender360-office-draft.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Dossier unavailable'},500)}
}
