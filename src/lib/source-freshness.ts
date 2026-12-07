import type {PrismaClient} from '@prisma/client';
import {procurementSources} from './public-source-collector';
export function evaluateFreshness(lastSeen:Date|null,now:Date,maxAgeHours=24){
 if(!Number.isFinite(now.getTime())||!Number.isFinite(maxAgeHours)||maxAgeHours<=0||maxAgeHours>168)throw Error('Invalid freshness policy');
 if(!lastSeen)return {status:'missing' as const,ageHours:null};
 const age=(now.getTime()-lastSeen.getTime())/3600000;
 if(!Number.isFinite(age)||age<0)return {status:'invalid' as const,ageHours:null};
 return {status:age>maxAgeHours?'stale' as const:'fresh' as const,ageHours:Math.round(age*100)/100};
}
export async function summarizePublisherFreshness(db:PrismaClient,now=new Date(),maxAgeHours=24){
 return Promise.all(Object.keys(procurementSources).map(async sourceId=>{
 const row=await db.publisherSnapshot.findFirst({where:{sourceId},orderBy:{lastSeenAt:'desc'},select:{lastSeenAt:true,sha256:true}});
 return {sourceId,lastSeenAt:row?.lastSeenAt.toISOString()??null,...evaluateFreshness(row?.lastSeenAt??null,now,maxAgeHours)};
 }));
}
