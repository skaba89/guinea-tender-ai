import {z} from 'zod';
import {calculateQuotation} from './quotation';
const id=z.string().trim().min(1).max(200);
const amount=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const row=z.object({id,designation:z.string().trim().min(1).max(500),unit:z.string().trim().min(1).max(50),quantity:amount.positive(),unitPriceMinor:amount}).strict();
// Public price schedule; intentionally excludes internal costs.
export function buildBpuDqe(input:unknown){
 const lines=z.array(row).min(1).max(300).parse(input);
 const total=calculateQuotation('GNF',lines.map(l=>({...l,unitCostMinor:0})));
 return {currency:'GNF',lines:lines.map(l=>({...l,totalMinor:l.quantity*l.unitPriceMinor})),totalMinor:total.revenueMinor,requiresHumanReview:true as const,submissionAuthorized:false as const};
}
