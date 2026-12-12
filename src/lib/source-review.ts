import {createHash} from 'node:crypto';
import {publisherSources,type PublisherSourceId} from './source-registry';
export function reviewPublisherSnapshot(input:{sourceId:PublisherSourceId;sourceUrl:string;kind:string;text:string;sha256:string;fetchedAt:string}){
 if(!Object.hasOwn(publisherSources,input.sourceId))throw Error('Unknown source');
 const source=publisherSources[input.sourceId],bytes=Buffer.from(input.text,'utf8');
 if(!source.authorized||!input.sourceUrl.startsWith(source.endpoint+'?')||input.kind!=='json'||!bytes.length||bytes.length>2*1024*1024||!Number.isFinite(Date.parse(input.fetchedAt))||createHash('sha256').update(bytes).digest('hex')!==input.sha256)throw Error('Invalid source evidence');
 return {sourceId:input.sourceId,sha256:input.sha256,fetchedAt:input.fetchedAt,bytes:bytes.length,requiresHumanReview:true as const,publishingAuthorized:false as const};
}

// Deterministic assessment for reviewers; never authorizes publication.
export function assessPublisherFreshness(input:Parameters<typeof reviewPublisherSnapshot>[0],nowMs:number,maxAgeMs:number){
 const reviewed=reviewPublisherSnapshot(input);
 if(!Number.isSafeInteger(nowMs)||nowMs<0||!Number.isSafeInteger(maxAgeMs)||maxAgeMs<=0)throw Error('Invalid freshness policy');
 const ageMs=nowMs-Date.parse(reviewed.fetchedAt);
 return {...reviewed,ageMs,freshness:ageMs<0?'future' as const:ageMs>maxAgeMs?'stale' as const:'fresh' as const};
}
