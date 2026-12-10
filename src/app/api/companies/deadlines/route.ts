import {NextRequest,NextResponse} from 'next/server';
import {db} from '@/lib/db';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {getRankedOpportunities} from '@/lib/ranked-opportunities';
import {previewDeadlineAlerts} from '@/lib/deadline-alerts';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 try{
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const companyId=request.nextUrl.searchParams.get('companyId')?.trim();if(!companyId||companyId.length>200)return reply({error:'Invalid company'},400);
 if(!await authorizeCompany(db,session.userId,companyId,'company:read'))return reply({error:'Forbidden'},403);
 const rawHorizon=request.nextUrl.searchParams.get('horizonDays');
 const horizon=rawHorizon===null?7:Number(rawHorizon);if(rawHorizon!==null&&(!/^\d{1,2}$/.test(rawHorizon)||!Number.isInteger(horizon)||horizon<1||horizon>30))return reply({error:'Invalid horizon'},400);
 const now=new Date(),ranking=await getRankedOpportunities(db,companyId,now);
 const ids=ranking.opportunities.filter(o=>o.priority!=='REVIEW'&&o.components.domain>0&&o.components.geography>0&&o.remainingDays!==null&&o.remainingDays<=horizon).map(o=>o.observationId);
 const rows=await db.tenderObservationVersion.findMany({where:{id:{in:ids},provenance:'verified_source'},select:{id:true,payloadJson:true}});
 return reply({...previewDeadlineAlerts(rows.map(r=>({id:r.id,observation:JSON.parse(r.payloadJson)})),now,horizon),eligibilityVerified:false});
 }catch{return reply({error:'Deadline preview unavailable'},500)}
}
