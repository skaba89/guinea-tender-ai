import { z } from 'zod';
export const planPolicy=Object.freeze({starter:{members:3,monthlyAiRuns:30,monthlyExports:10},business:{members:15,monthlyAiRuns:300,monthlyExports:100},enterprise:{members:100,monthlyAiRuns:2000,monthlyExports:1000}});
const subscription=z.object({plan:z.enum(['starter','business','enterprise']),status:z.enum(['trial','active','suspended','expired']),validUntil:z.iso.datetime({offset:true})}).strict();
const usage=z.object({members:z.number().int().nonnegative(),monthlyAiRuns:z.number().int().nonnegative(),monthlyExports:z.number().int().nonnegative()}).strict();
export function checkEntitlement(input:unknown,counts:unknown,feature:keyof typeof planPolicy.starter,now:Date){
 const s=subscription.parse(input),u=usage.parse(counts);
 if(!Number.isFinite(now.getTime())||!Object.hasOwn(planPolicy.starter,feature))throw new Error('Invalid entitlement request');
 const limit=planPolicy[s.plan][feature],remaining=Math.max(0,limit-u[feature]);
 const active=(s.status==='trial'||s.status==='active')&&Date.parse(s.validUntil)>now.getTime();
 return {allowed:active&&remaining>0,remaining,limit,reason:!active?'inactive':remaining===0?'quota_exhausted':'available'};
}
