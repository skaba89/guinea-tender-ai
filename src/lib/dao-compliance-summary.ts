import {buildDaoReviewChecklist} from './dao-review-checklist';
import type {DaoPage} from './dao-extraction';
export function summarizeDaoCompliance(pages:readonly DaoPage[],outputs:readonly unknown[]){
 const checklist=buildDaoReviewChecklist(pages,outputs);
 const sections=(['administrative','technical','financial'] as const).map(section=>{
 const items=checklist.requirements.filter(r=>r.section===section);
 return {section,total:items.length,blocking:items.filter(r=>r.blocking).length,unknownMandatory:items.filter(r=>r.mandatory==='unknown').length};
 });
 return {...checklist,sections,blockingCount:checklist.requirements.filter(r=>r.blocking).length,readyForSubmission:false as const};
}
