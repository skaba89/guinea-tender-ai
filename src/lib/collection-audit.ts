import {validateCollectionResults} from './collection-result-contract';
import type { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { runCollection } from './collection-runner';
import type { ProcurementSourceId } from './public-source-collector';
// Trusted worker only. Lease spans bounded collector execution; no automatic scheduling.
export async function runAuditedCollection(db:PrismaClient,sources:readonly ProcurementSourceId[],runner=runCollection){
 if(process.env.ENABLE_PUBLISHER_COLLECTION!=='true')throw new Error('Collection disabled');
 if(!sources.length||sources.length>2||new Set(sources).size!==sources.length)throw new Error('Invalid collection scope');
 const owner=randomUUID(),now=new Date(),until=new Date(now.getTime()+10*60000);
 await db.collectionLease.upsert({where:{id:'publisher'},create:{id:'publisher',owner:'',expiresAt:new Date(0)},update:{}});
 const acquired=await db.collectionLease.updateMany({where:{id:'publisher',expiresAt:{lte:now}},data:{owner,expiresAt:until}});
 if(acquired.count!==1)return {status:'busy' as const};
 let runId:string|undefined;
 try{
 const run=await db.collectionRun.create({data:{status:'running',sourcesJson:JSON.stringify(sources)}});runId=run.id;
 const results=await runner(sources);
 validateCollectionResults(sources,results);
 const status=results.every(r=>r.status==='collected')?'collected':results.some(r=>r.status==='collected')?'partial':'failed';
 await db.collectionRun.update({where:{id:run.id},data:{status,resultsJson:JSON.stringify(results),finishedAt:new Date()}});
 return {status,runId:run.id};
 }catch(e){if(runId)await db.collectionRun.update({where:{id:runId},data:{status:'failed',finishedAt:new Date()}});throw e}
 finally{await db.collectionLease.updateMany({where:{id:'publisher',owner},data:{expiresAt:new Date(0)}})}
}
