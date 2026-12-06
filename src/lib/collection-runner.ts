import { collectPublicSource,type ProcurementSourceId } from './public-source-collector';
type Snapshot=Awaited<ReturnType<typeof collectPublicSource>>;
type RunResult={sourceId:ProcurementSourceId;status:'collected'|'failed';attempts:number;sha256?:string;fetchedAt?:string};
// Internal runner. Persistence, leases, schedule and approved publisher access are separate gates.
export async function runCollection(sources:readonly ProcurementSourceId[],collect:(id:ProcurementSourceId)=>Promise<Snapshot>=collectPublicSource,delay:(ms:number)=>Promise<void>=ms=>new Promise(resolve=>setTimeout(resolve,ms))){
 if(process.env.ENABLE_PUBLISHER_COLLECTION!=='true')throw new Error('Collection disabled');
 if(sources.length>2||new Set(sources).size!==sources.length)throw new Error('Invalid collection scope');
 const results:RunResult[]=[];
 for(const id of sources){
 let completed=false;
 for(let attempt=1;attempt<=2;attempt++){
 try{const item=await collect(id);results.push({sourceId:id,status:'collected',attempts:attempt,sha256:item.sha256,fetchedAt:item.fetchedAt});completed=true;break}
 catch{if(attempt===1)await delay(2000)}
 }
 if(!completed)results.push({sourceId:id,status:'failed',attempts:2});
 }
 return results;
}
