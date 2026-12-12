import {NextRequest,NextResponse} from 'next/server';
import {db} from '@/lib/db';
import {withCompanyScope} from '@/lib/tenant-scope';
import {resolveRequestSession} from '@/lib/session-http';
import {authorizeCompany} from '@/lib/company-authorization';
import {planPolicy} from '@/lib/plan-entitlements';
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export const dynamic='force-dynamic';
export async function GET(request:NextRequest){
 try{
 const session=await resolveRequestSession(db,request);if(!session)return reply({error:'Unauthorized'},401);
 const companyId=request.nextUrl.searchParams.get('companyId')?.trim();if(!companyId||companyId.length>200)return reply({error:'Invalid company'},400);
 if(!await authorizeCompany(db,session.userId,companyId,'company:read'))return reply({error:'Forbidden'},403);
 const now=new Date(),month=now.toISOString().slice(0,7);
 const [subscription,usage]=await withCompanyScope(db,companyId,async tx=>[await tx.companySubscription.findUnique({where:{companyId}}),await tx.companyUsage.findMany({where:{companyId,month},select:{feature:true,count:true}})] as const);
 const plan=subscription&&Object.hasOwn(planPolicy,subscription.plan)?planPolicy[subscription.plan as keyof typeof planPolicy]:null;
 const active=!!(plan&&subscription&&['active','trial'].includes(subscription.status)&&subscription.validUntil>now);
 const features=(['monthlyAiRuns','monthlyExports'] as const).map(feature=>{const used=usage.find(x=>x.feature===feature)?.count??0;const limit=plan?.[feature]??0;return {feature,used,limit,remaining:active?Math.max(0,limit-used):0}});
 return reply({month,active,plan:plan?subscription?.plan:null,status:subscription?.status??'unprovisioned',validUntil:subscription?.validUntil??null,features});
 }catch{return reply({error:'Usage unavailable'},500)}
}
