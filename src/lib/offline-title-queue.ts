import {z} from 'zod';
const id=z.string().trim().min(1).max(200);
const edit=z.object({companyId:id,draftId:id,userId:id,title:z.string().trim().min(1).max(500),baseUpdatedAt:z.iso.datetime({offset:true})}).strict();
// Pure queue policy: caller supplies verified user/company scope. No persistent browser storage.
export function queueOfflineTitle(queue:readonly unknown[],raw:unknown,scope:{companyId:string;userId:string}){
 const next=edit.parse(raw);
 if(next.companyId!==scope.companyId||next.userId!==scope.userId||queue.length>100)throw Error('Invalid queue scope');
 const entries=queue.map(e=>edit.parse(e));
 if(entries.some(e=>e.companyId!==scope.companyId||e.userId!==scope.userId)||new Set(entries.map(e=>e.draftId)).size!==entries.length)throw Error('Invalid existing queue');
 const existing=entries.find(e=>e.draftId===next.draftId);
 if(existing&&existing.baseUpdatedAt!==next.baseUpdatedAt)throw Error('Conflicting base version');
 const result=entries.filter(e=>e.draftId!==next.draftId).concat(next);
 if(result.length>100)throw Error('Queue full');
 return result;
}
