// Pure synchronization precondition. No browser storage or automatic upload.
export function checkDraftRevision(localBase:number,remoteRevision:number){
 if(!Number.isSafeInteger(localBase)||localBase<0||!Number.isSafeInteger(remoteRevision)||remoteRevision<0)throw Error('Invalid revision');
 return {canApply:localBase===remoteRevision,requiresConflictReview:localBase!==remoteRevision};
}
