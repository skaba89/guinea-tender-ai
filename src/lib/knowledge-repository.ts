import type { PrismaClient } from '@prisma/client';
import {withCompanyScope} from './tenant-scope';
import {proposalRequestSchema} from './proposal-request';
import { compileProposalDraft,type ProposalRequirement } from './proposal-draft';
// Caller must authorize the company and approve content through a separate reviewed workflow.
export async function compileCompanyProposal(db:PrismaClient,companyId:string,requirements:readonly ProposalRequirement[]){
 const validated=proposalRequestSchema.parse({companyId,requirements});
 if(validated.companyId!==companyId)throw Error('Invalid company scope');
 const ids=[...new Set(validated.requirements.flatMap(r=>r.contentIds))];
 if(ids.length>500)throw new Error('Too many content references');
 const library=await withCompanyScope(db,companyId,tx=>tx.knowledgeContent.findMany({where:{companyId,id:{in:ids},approved:true},select:{id:true,text:true,approved:true}}));
 return compileProposalDraft(validated.requirements,library);
}
