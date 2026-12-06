import { z } from 'zod';
const requirement=z.object({id:z.string().trim().min(1).max(100),title:z.string().trim().min(1).max(500),section:z.enum(['administrative','technical','financial']),mandatory:z.enum(['yes','no','unknown']),page:z.number().int().positive(),quote:z.string().trim().min(1).max(1500)}).strict();
const schema=z.object({requirements:z.array(requirement).max(300)}).strict();
export type DaoPage={page:number;text:string};
const normalize=(s:string)=>s.normalize('NFC').replace(/\s+/gu,' ').trim();
export function validateDaoExtraction(raw:unknown,pages:readonly DaoPage[]){
 if(typeof raw!=='string'||raw.length>500000)throw new Error('Invalid extraction response');
 const parsed=schema.parse(JSON.parse(raw));
 const source=new Map<number,string>();
 for(const p of pages){if(!Number.isSafeInteger(p.page)||p.page<1||source.has(p.page)||typeof p.text!=='string')throw new Error('Invalid source page');source.set(p.page,normalize(p.text))}
 const ids=new Set<string>();
 for(const r of parsed.requirements){if(ids.has(r.id)||!source.get(r.page)?.includes(normalize(r.quote)))throw new Error('Unverified or duplicate requirement');ids.add(r.id)}
 return {requirements:parsed.requirements,inventoryComplete:false as const,requiresHumanReview:true as const};
}
