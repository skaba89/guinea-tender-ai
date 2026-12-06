import type {PrismaClient} from '@prisma/client';
import {planPolicy} from './plan-entitlements';
type Feature='monthlyAiRuns'|'monthlyExports';
// Trusted server-side pilot. Counts attempts, not successful delivery. No payment integration.
export async function reserveCompanyUsage(db:PrismaClient,companyId:string,feature:Feature,now=new Date()){
 if(!companyId.trim()||!Number.isFinite(now.getTime())||!['monthlyAiRuns','monthlyExports'].includes(feature))throw Error('Invalid quota scope');
 const month=now.toISOString().slice(0,7);
 return db.$transaction(async tx=>{
 const s=await tx.companySubscription.findUnique({where:{companyId}});
 if(!s||!['active','trial'].includes(s.status)||s.validUntil<=now||!Object.hasOwn(planPolicy,s.plan))return {allowed:false,reason:'inactive'};
 const limit=planPolicy[s.plan as keyof typeof planPolicy][feature];
 const key={companyId,month,feature};
 await tx.companyUsage.upsert({where:{companyId_month_feature:key},create:{...key,count:0},update:{}});
 const changed=await tx.companyUsage.updateMany({where:{...key,count:{lt:limit}},data:{count:{increment:1}}});
 return {allowed:changed.count===1,reason:changed.count===1?'reserved':'quota_exhausted'};
 },{isolationLevel:'Serializable'});
}
