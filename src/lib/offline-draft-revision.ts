// Pure synchronization precondition. No browser storage or automatic upload.
export function checkDraftRevision(localBase:number,remoteRevision:number){
 if(!Number.isSafeInteger(localBase)||localBase<0||!Number.isSafeInteger(remoteRevision)||remoteRevision<0)throw Error('Invalid revision');
 return {canApply:localBase===remoteRevision,requiresConflictReview:localBase!==remoteRevision};
}

// Call from an authorized synchronization service before an atomic revision update.
export function assessScopedDraftSync(local:{companyId:string;draftId:string;baseRevision:number},remote:{companyId:string;draftId:string;revision:number}){
 for(const id of [local.companyId,local.draftId,remote.companyId,remote.draftId])if(!id.trim()||id.length>200)throw Error('Invalid draft scope');
 if(local.companyId!==remote.companyId||local.draftId!==remote.draftId)throw Error('Draft scope mismatch');
 const result=checkDraftRevision(local.baseRevision,remote.revision);
 if(result.canApply&&remote.revision===Number.MAX_SAFE_INTEGER)throw Error('Revision overflow');
 return {...result,nextRevision:result.canApply?remote.revision+1:null};
}
