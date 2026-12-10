import {NextRequest,NextResponse} from 'next/server';
import {z} from 'zod';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {readBoundedJson,RequestBodyError} from '@/lib/bounded-json';
import {assessAdministrativeInventory} from '@/lib/document-validity';
const id=z.string().trim().min(1).max(200),kind=z.string().trim().min(1).max(100),date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema=z.object({companyId:id,requiredKinds:z.array(kind).max(100),documents:z.array(z.object({id,kind,issuedOn:date,expiresOn:date.nullable()}).strict()).max(500),asOf:date,warningDays:z.number().int().min(0).max(365).optional()}).strict();
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(request:NextRequest){
 try{
 if(!process.env.APP_ORIGIN||request.headers.get('origin')!==process.env.APP_ORIGIN)return reply({error:'Forbidden'},403);
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const parsed=schema.safeParse(await readBoundedJson(request,256*1024));if(!parsed.success)return reply({error:'Invalid inventory'},400);
 const v=parsed.data;if(!await authorizeCompany(db,session.userId,v.companyId,'bid:write'))return reply({error:'Forbidden'},403);
 try{return reply({...assessAdministrativeInventory(v.requiredKinds,v.documents,v.asOf,v.warningDays),source:'user_supplied_metadata',storageVerified:false})}catch{return reply({error:'Invalid inventory dates or identity'},400)}
 }catch(e){if(e instanceof RequestBodyError)return reply({error:e.message},e.status);return reply({error:'Inventory unavailable'},500)}
}
