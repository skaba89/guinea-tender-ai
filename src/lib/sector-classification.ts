import { z } from 'zod';
export const sectors=['technology','mining','construction','transport','education','health','agriculture','energy','finance','professional_services','other'] as const;
const schema=z.object({sectors:z.array(z.object({sector:z.enum(sectors),quote:z.string().trim().min(1).max(500)}).strict()).max(5)}).strict();
export function validateSectorClassification(raw:unknown,source:string){
 if(typeof raw!=='string'||raw.length>10000||!source.trim()||source.length>20000)throw new Error('Invalid classification input');
 const result=schema.parse(JSON.parse(raw)),seen=new Set<string>();
 for(const item of result.sectors){if(seen.has(item.sector)||!source.includes(item.quote))throw new Error('Unverified sector citation');seen.add(item.sector)}
 return {sectors:result.sectors,requiresHumanReview:true as const,eligibility:'unknown' as const};
}
