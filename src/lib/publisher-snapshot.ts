import type {PrismaClient} from '@prisma/client';
import {collectPublicSource,type ProcurementSourceId} from './public-source-collector';
import {reviewPublisherSnapshot,assessPublisherFreshness} from './source-review';
import {runCollection} from './collection-runner';
import {runAuditedCollection} from './collection-audit';
type Snapshot=Awaited<ReturnType<typeof collectPublicSource>>;
export async function persistPublisherSnapshot(db:PrismaClient,snapshot:Snapshot){
 reviewPublisherSnapshot(snapshot);
 const time=new Date(snapshot.fetchedAt);
 const row=await db.publisherSnapshot.upsert({where:{sourceId_sha256:{sourceId:snapshot.sourceId,sha256:snapshot.sha256}},create:{sourceId:snapshot.sourceId,sha256:snapshot.sha256,sourceUrl:snapshot.sourceUrl,kind:snapshot.kind,body:snapshot.text,lastSeenAt:time},update:{}});
 await db.publisherSnapshot.updateMany({where:{id:row.id,lastSeenAt:{lt:time}},data:{lastSeenAt:time}});
 return row.id;
}
// Explicit opt-in; raw snapshots remain internal, never promoted to verified notices.
export async function collectWithSnapshots(db:PrismaClient,sources:readonly ProcurementSourceId[],collect=collectPublicSource){
 if(process.env.ENABLE_PUBLISHER_SNAPSHOT_STORAGE!=='true')throw Error('Snapshot storage disabled');
 return runAuditedCollection(db,sources,ids=>runCollection(ids,async id=>{const snapshot=await collect(id);if(snapshot.sourceId!==id)throw Error('Unexpected collector source');if(assessPublisherFreshness(snapshot,Date.now(),86400000).freshness!=='fresh')throw Error('Stale or future collector snapshot');await persistPublisherSnapshot(db,snapshot);return snapshot}));
}
