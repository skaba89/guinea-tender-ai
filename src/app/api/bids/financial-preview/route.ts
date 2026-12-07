import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {calculateQuotation} from '@/lib/quotation';
import {calculateTaxSchedule} from '@/lib/quotation-tax';
import {formatGuineanFranc} from '@/lib/gnf-format';
const id=z.string().trim().min(1).max(200);
const schema=z.object({companyId:id,lines:z.array(z.object({id,quantity:z.number().int().positive(),unitPriceMinor:z.number().int().nonnegative(),unitCostMinor:z.number().int().nonnegative()}).strict()).min(1).max(300),taxes:z.array(z.object({id,rateBasisPoints:z.number().int().min(0).max(10000)}).strict()).max(20)}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,512*1024));if(!parsed.success)return reply({error:'Invalid quotation'},400);
 if(!await authorizeCompany(db,session.userId,parsed.data.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 try{const quote=calculateQuotation('GNF',parsed.data.lines),tax=calculateTaxSchedule('GNF',parsed.data.lines,parsed.data.taxes);return reply({quote,tax,formattedGross:formatGuineanFranc(tax.grossMinor),requiresHumanReview:true,submissionAuthorized:false})}catch{return reply({error:'Invalid monetary amounts'},400)}
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Preview unavailable'},500)}
}
