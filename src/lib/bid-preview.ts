import { z } from 'zod';
import { assessBid } from './bid-assessment';
import { buildDossierManifest } from './dossier-manifest';
import { calculateQuotation } from './quotation';
const id=z.string().trim().min(1).max(200);
const assessment=z.object({value:z.number().min(0).max(100),evidence:id}).strict();
const criteria=z.object({domain:assessment.optional(),administration:assessment.optional(),technical:assessment.optional(),references:assessment.optional(),financial:assessment.optional(),personnel:assessment.optional(),profitability:assessment.optional(),preparation:assessment.optional(),geography:assessment.optional()}).strict();
export const previewSchema=z.object({
 companyId:id, criteria,
 requirements:z.array(z.object({id,title:id,mandatory:z.boolean(),section:z.enum(['administrative','technical','financial']),status:z.enum(['met','unmet','unknown']),evidenceId:id.optional()}).strict()).max(300),
 inventoryComplete:z.boolean(),
 currency:z.string().regex(/^[A-Z]{3}$/),
 lines:z.array(z.object({id,quantity:z.number().int().positive(),unitPriceMinor:z.number().int().nonnegative(),unitCostMinor:z.number().int().nonnegative()}).strict()).min(1).max(300)
}).strict();
export function previewBid(input:z.infer<typeof previewSchema>){
 const assessment=assessBid({criteria:input.criteria,requirements:input.requirements,requirementInventoryComplete:input.inventoryComplete});
 const dossier=buildDossierManifest(input.requirements.map(r=>({...r,evidenceId:r.status==='met'?r.evidenceId:undefined})),input.inventoryComplete);
 const financial=calculateQuotation(input.currency,input.lines);
 return {assessment,dossier,financial,mode:'unverified_preview' as const,submissionAuthorized:false as const};
}
