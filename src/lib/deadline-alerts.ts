import {tenderObservationSchema} from './tender-observation';
export function previewDeadlineAlerts(input:readonly {id:string;observation:unknown}[],now:Date,horizonDays=7){
 if(!Number.isFinite(now.getTime())||!Number.isInteger(horizonDays)||horizonDays<1||horizonDays>30||input.length>5000)throw Error('Invalid alert scope');
 const seen=new Set<string>(),keys=new Set<string>(),alerts:{key:string;observationId:string;title:string;deadlineAt:string;remainingHours:number}[]=[];
 for(const item of input){
 if(!item.id.trim()||seen.has(item.id))throw Error('Invalid observation identity');seen.add(item.id);
 const o=tenderObservationSchema.parse(item.observation);
 if(o.provenance!=='verified_source'||o.status!=='open'||!o.deadlineAt)continue;
 const delta=Date.parse(o.deadlineAt)-now.getTime();
 if(delta<=0||delta>horizonDays*86400000)continue;
 const key=JSON.stringify([o.sourceId,o.externalReference,o.deadlineAt]);if(keys.has(key))continue;keys.add(key);
 alerts.push({key,observationId:item.id,title:o.title,deadlineAt:o.deadlineAt,remainingHours:Math.ceil(delta/3600000)});
 }
 return {alerts:alerts.sort((a,b)=>Date.parse(a.deadlineAt)-Date.parse(b.deadlineAt)),deliveryAuthorized:false as const};
}
