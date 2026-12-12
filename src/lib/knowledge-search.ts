import {withCompanyScope} from './tenant-scope';
import type { PrismaClient } from '@prisma/client';
const words=(s:string)=>[...new Set(s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3))];
export function rankKnowledge<T extends {id:string;title:string;text:string}>(query:string,items:readonly T[],limit=10){
 if(!Number.isSafeInteger(limit)||limit<1||limit>30||query.length>1000)throw new Error('Invalid search');
 const terms=words(query);if(!terms.length)return [];
 return items.map(item=>{const title=new Set(words(item.title)),body=new Set(words(item.text));return {item,score:terms.reduce((s,w)=>s+(title.has(w)?3:0)+(body.has(w)?1:0),0)}}).filter(r=>r.score>0).sort((a,b)=>b.score-a.score||a.item.id.localeCompare(b.item.id)).slice(0,limit);
}
// Caller must authorize company access. Bounded lexical baseline, not vector RAG.
export async function searchApprovedKnowledge(db:PrismaClient,companyId:string,query:string,limit=10){
 if(!companyId.trim())throw new Error('Missing company');
 const items=await withCompanyScope(db,companyId,tx=>tx.knowledgeContent.findMany({where:{companyId,approved:true},select:{id:true,title:true,text:true},orderBy:{id:'asc'},take:500}));
 return rankKnowledge(query,items,limit);
}
