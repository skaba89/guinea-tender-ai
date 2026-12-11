import {z} from 'zod';
const id=z.string().trim().min(1).max(200);
const entry=z.object({companyId:id,draftId:id,actorId:id,creatorId:id,action:z.enum(['request_review','approve','return_to_draft']),occurredAt:z.iso.datetime({offset:true})}).strict();
// Construct an audit record only after server authorization and successful transition.
// Persistence and transaction with the transition are required before treating it as evidence.
export function buildBidReviewAudit(raw:unknown){
 const e=entry.parse(raw);
 if(e.action!=='request_review'&&e.actorId===e.creatorId)throw Error('Independent review required');
 return {...e,previousStage:e.action==='request_review'?'drafting':'in_review',nextStage:e.action==='request_review'?'in_review':e.action==='approve'?'approved':'drafting',submissionAuthorized:false as const};
}
