import type { PrismaClient } from '@prisma/client';
import { compileProposalDraft,type ProposalRequirement } from './proposal-draft';
// Caller must authorize the company and approve content through a separate reviewed workflow.
export async function compileCompanyProposal(db:PrismaClient,companyId:string,requirements:readonly ProposalRequirement[]){
 if(!companyId.trim()||requirements.length>300)throw new Error('Invalid company or requirements');
 const ids=[...new Set(requirements.flatMap(r=>r.contentIds))];
 if(ids.length>500)throw new Error('Too many content references');
 const library=await db.knowledgeContent.findMany({where:{companyId,id:{in:ids},approved:true},select:{id:true,text:true,approved:true}});
 return compileProposalDraft(requirements,library);
}
