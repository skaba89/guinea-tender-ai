export type BidStage='discovered'|'qualified'|'drafting'|'review'|'approved'|'archived';
const transitions:Record<BidStage,readonly BidStage[]>={discovered:['qualified','archived'],qualified:['drafting','archived'],drafting:['review','archived'],review:['drafting','approved','archived'],approved:['drafting','archived'],archived:[]};
export function transitionBid(input:{from:BidStage;to:BidStage;actorId:string;mayApprove:boolean;mandatoryResolved:boolean;inventoryVerified:boolean;reviewedRevision:string;currentRevision:string}){
 if(!input.actorId.trim()||!Object.hasOwn(transitions,input.from)||!transitions[input.from].includes(input.to))throw new Error('Invalid transition');
 if(input.to==='approved'&&(!input.mayApprove||!input.mandatoryResolved||!input.inventoryVerified||!input.currentRevision.trim()||input.currentRevision!==input.reviewedRevision))throw new Error('Approval blocked');
 return {stage:input.to,actorId:input.actorId,revision:input.currentRevision,submissionAuthorized:false as const};
}
