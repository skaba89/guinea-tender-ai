import {prepareDaoBatches} from './dao-batches';
import {validateDaoExtraction,type DaoPage} from './dao-extraction';
export async function runDaoBatchReview(pages:readonly DaoPage[],analyze:(batch:readonly DaoPage[])=>Promise<unknown>,reserve:()=>Promise<boolean>,maxBatches=5){
 const prepared=prepareDaoBatches(pages);
 if(!Number.isInteger(maxBatches)||maxBatches<1||maxBatches>10||prepared.batches.length>maxBatches)throw Error('Batch budget exceeded');
 const results:ReturnType<typeof validateDaoExtraction>[]=[];
 for(const batch of prepared.batches){
 if(!await reserve())throw Error('Quota unavailable');
 results.push(validateDaoExtraction(await analyze(batch),batch));
 }
 return {fingerprint:prepared.fingerprint,results,inventoryComplete:false as const,submissionAuthorized:false as const,requiresHumanReview:true as const};
}
