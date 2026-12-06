import {validateDaoExtraction,type DaoPage} from './dao-extraction';
import {prepareDaoBatches} from './dao-batches';
export function aggregateDaoReview(pages:readonly DaoPage[],outputs:readonly unknown[]){
 const prepared=prepareDaoBatches(pages);
 if(outputs.length!==prepared.batches.length)throw Error('Incomplete batch results');
 const results=prepared.batches.map((batch,i)=>{
 if(typeof outputs[i]!=='string')throw Error('Invalid batch response');
 return validateDaoExtraction(outputs[i] as string,batch);
 });
 return {fingerprint:prepared.fingerprint,pageCount:prepared.pageCount,batchCount:results.length,results,inventoryComplete:false as const,requiresHumanReview:true as const,submissionAuthorized:false as const};
}
