import {classifyTenderSector} from './sector-agent';
import {validateSectorClassification} from './sector-classification';
import {tenderObservationSchema} from './tender-observation';
import type {TenderObservation} from './tender-observation';
type Classification=ReturnType<typeof validateSectorClassification>;
export async function classifyObservationBatch(input:readonly {id:string;observation:unknown}[],classify:(source:string)=>Promise<Classification>=classifyTenderSector){
 if(process.env.ENABLE_TENDER_CLASSIFIER!=='true')throw Error('Classifier disabled');
 if(!input.length||input.length>10||new Set(input.map(x=>x.id)).size!==input.length)throw Error('Invalid batch');
 const output:{id:string;status:'classified'|'skipped'|'failed';classification?:Classification}[]=[];
 for(const item of input){
 const parsed=tenderObservationSchema.safeParse(item.observation);
 if(!item.id.trim()||!parsed.success||parsed.data.provenance!=='verified_source'){output.push({id:item.id,status:'skipped'});continue}
 const o:TenderObservation=parsed.data;
 const source=o.title+'\n'+o.issuer;
 try{const result=await classify(source);const classification=validateSectorClassification(JSON.stringify({sectors:result.sectors}),source);output.push({id:item.id,status:'classified',classification})}catch{output.push({id:item.id,status:'failed'})}
 }
 return {results:output,requiresHumanReview:true as const,eligibilityVerified:false as const};
}
