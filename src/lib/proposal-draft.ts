export type ApprovedContent={id:string;text:string;approved:boolean};
export type ProposalRequirement={id:string;title:string;contentIds:readonly string[]};
// Internal draft compiler. Content approval and ownership must be established server-side.
export function compileProposalDraft(requirements:readonly ProposalRequirement[],library:readonly ApprovedContent[]){
 const approved=new Map<string,string>(),seen=new Set<string>();
 for(const item of library){if(!item.id.trim()||seen.has(item.id))throw new Error('Duplicate or invalid content');seen.add(item.id);if(item.approved&&item.text.trim())approved.set(item.id,item.text)}
 const ids=new Set<string>();
 const sections=requirements.map(r=>{
 if(!r.id.trim()||!r.title.trim()||ids.has(r.id))throw new Error('Invalid requirement');ids.add(r.id);
 const refs=[...new Set(r.contentIds)],missing=refs.filter(id=>!approved.has(id));
 const citations=refs.filter(id=>approved.has(id)).map(id=>({id,text:approved.get(id)!}));
 return {id:r.id,title:r.title,citations,missing,status:refs.length&&missing.length===0?'drafted' as const:'needs_review' as const};
 });
 return {sections,requiresHumanReview:true as const,submissionAuthorized:false as const};
}
