import {collectPublicSource,procurementSources,type ProcurementSourceId} from '../src/lib/public-source-collector';
async function main(){
 if(process.env.ENABLE_PUBLISHER_QUALIFICATION!=='true')throw Error('Qualification disabled');
 const ids=(process.env.APPROVED_PUBLISHER_SOURCES||'').split(',').map(s=>s.trim()).filter(Boolean);
 if(!ids.length||ids.some(s=>!Object.hasOwn(procurementSources,s))||new Set(ids).size!==ids.length)throw Error('Approved publisher scope required');
 for(const id of ids as ProcurementSourceId[]){
 try{
 const snapshot=await collectPublicSource(id);
 const shape=snapshot.kind==='json'?Object.keys(JSON.parse(snapshot.text)).slice(0,30):[];
 console.log(JSON.stringify({sourceId:id,status:'reachable',fetchedAt:snapshot.fetchedAt,sha256:snapshot.sha256,bytes:Buffer.byteLength(snapshot.text),jsonKeys:shape,normalized:false}));
 }catch{console.log(JSON.stringify({sourceId:id,status:'unqualified',normalized:false}));process.exitCode=1}
 }
}
main().catch(()=>{console.error('Publisher qualification unavailable');process.exitCode=1});
