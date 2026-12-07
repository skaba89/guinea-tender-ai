import {createHash} from 'node:crypto';
import {aggregateDaoReview} from './dao-review-aggregation';
import type {DaoPage} from './dao-extraction';
export function buildDaoReviewChecklist(pages:readonly DaoPage[],outputs:readonly unknown[]){
 const review=aggregateDaoReview(pages,outputs);
 const requirements=review.results.flatMap((batch,i)=>batch.requirements.map(r=>({
 ...r,sourceRequirementId:r.id,id:createHash('sha256').update(JSON.stringify([review.fingerprint,i,r.id])).digest('hex'),
 reviewStatus:'pending' as const,evidenceId:null,blocking:r.mandatory!=='no'
 })));
 return {documentFingerprint:review.fingerprint,requirements,inventoryComplete:false as const,submissionAuthorized:false as const,requiresHumanReview:true as const};
}
