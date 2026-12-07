import {createHash} from 'node:crypto';
import {procurementSources,type ProcurementSourceId} from './public-source-collector';
export function reviewPublisherSnapshot(input:{sourceId:ProcurementSourceId;sourceUrl:string;kind:string;text:string;sha256:string;fetchedAt:string}){
 if(!Object.hasOwn(procurementSources,input.sourceId))throw Error('Unknown source');
 const config=procurementSources[input.sourceId],bytes=Buffer.from(input.text,'utf8');
 if(config.url!==input.sourceUrl||config.kind!==input.kind||!bytes.length||bytes.length>2*1024*1024||!Number.isFinite(Date.parse(input.fetchedAt))||createHash('sha256').update(bytes).digest('hex')!==input.sha256)throw Error('Invalid source evidence');
 return {sourceId:input.sourceId,sha256:input.sha256,fetchedAt:input.fetchedAt,bytes:bytes.length,requiresHumanReview:true as const,publishingAuthorized:false as const};
}
