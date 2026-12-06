import type {PrismaClient} from '@prisma/client';
import {createHash} from 'node:crypto';
import {collectPublicSource,procurementSources,type ProcurementSourceId} from './public-source-collector';
import {runCollection} from './collection-runner';
import {runAuditedCollection} from './collection-audit';
type Snapshot=Awaited<ReturnType<typeof collectPublicSource>>;
export async function persistPublisherSnapshot(db:PrismaClient,snapshot:Snapshot){
 const config=procurementSources[snapshot.sourceId];
 if(!config||snapshot.sourceUrl!==config.url||snapshot.kind!==config.kind)throw Error('Invalid publisher identity');
 const bytes=Buffer.from(snapshot.text,'utf8'),time=new Date(snapshot.fetchedAt);
 if(!bytes.length||bytes.length>2*1024*1024||!Number.isFinite(time.getTime())||createHash('sha256').update(bytes).digest('hex')!==snapshot.sha256)throw Error('Invalid snapshot');
 const row=await db.publisherSnapshot.upsert({where:{sourceId_sha256:{sourceId:snapshot.sourceId,sha256:snapshot.sha256}},create:{sourceId:snapshot.sourceId,sha256:snapshot.sha256,sourceUrl:snapshot.sourceUrl,kind:snapshot.kind,body:snapshot.text,lastSeenAt:time},update:{}});
 await db.publisherSnapshot.updateMany({where:{id:row.id,lastSeenAt:{lt:time}},data:{lastSeenAt:time}});
 return row.id;
}
// Explicit opt-in; raw snapshots remain internal, never promoted to verified notices.
export async function collectWithSnapshots(db:PrismaClient,sources:readonly ProcurementSourceId[],collect=collectPublicSource){
 if(process.env.ENABLE_PUBLISHER_SNAPSHOT_STORAGE!=='true')throw Error('Snapshot storage disabled');
 return runAuditedCollection(db,sources,ids=>runCollection(ids,async id=>{const snapshot=await collect(id);await persistPublisherSnapshot(db,snapshot);return snapshot}));
}
