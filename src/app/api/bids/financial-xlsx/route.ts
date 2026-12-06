import {reserveCompanyUsage} from '@/lib/usage-reservation';
import {NextRequest,NextResponse} from 'next/server';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {z} from 'zod';
import {renderFinancialXlsx} from '@/lib/financial-xlsx';
const id=z.string().trim().min(1).max(200);
const schema=z.object({companyId:id,currency:z.string().regex(/^[A-Z]{3}$/),lines:z.array(z.object({id,quantity:z.number().int().positive(),unitPriceMinor:z.number().int().nonnegative()}).strict()).min(1).max(300)}).strict();
const reply=(body:unknown,status:number)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,512*1024));if(!parsed.success)return reply({error:'Invalid financial request'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 const quota=await reserveCompanyUsage(db,parsed.data.companyId,'monthlyExports');
 if(!quota.allowed)return reply({error:'Feature quota unavailable'},quota.reason==='quota_exhausted'?429:403);
 let bytes:Buffer;try{bytes=renderFinancialXlsx(parsed.data.currency,parsed.data.lines.map(l=>({...l,unitCostMinor:0})))}catch{return reply({error:'Invalid monetary amounts'},400)}
 return new NextResponse(new Uint8Array(bytes),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="tender360-financial-draft.xlsx"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Export unavailable'},500)}
}
