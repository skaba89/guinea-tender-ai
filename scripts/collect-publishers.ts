import {PrismaClient} from '@prisma/client';
import {procurementSources,type ProcurementSourceId} from '../src/lib/public-source-collector';
import {collectWithSnapshots} from '../src/lib/publisher-snapshot';
import {runAuditedCollection} from '../src/lib/collection-audit';
// Only a trusted operator may select sources with confirmed access permission.
async function main(){
 if(process.env.ENABLE_PUBLISHER_COLLECTION!=='true')throw Error('Collection disabled');
 const configured=(process.env.APPROVED_PUBLISHER_SOURCES||'').split(',').map(s=>s.trim()).filter(Boolean);
 if(!configured.length||configured.some(s=>!Object.hasOwn(procurementSources,s))||new Set(configured).size!==configured.length)throw Error('Approved source configuration required');
 const db=new PrismaClient();
 try{
 const run=process.env.ENABLE_PUBLISHER_SNAPSHOT_STORAGE==='true'?collectWithSnapshots:runAuditedCollection;
 const result=await run(db,configured as ProcurementSourceId[]);
 console.log(JSON.stringify(result));
 if(result.status!=='collected'&&result.status!=='busy')process.exitCode=1;
 }finally{await db.$disconnect()}
}
main().catch(()=>{console.error('Publisher collection unavailable');process.exitCode=1});
