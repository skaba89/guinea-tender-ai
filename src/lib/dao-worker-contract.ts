import {z} from 'zod';
import {prepareDaoBatches} from './dao-batches';
const schema=z.object({sha256:z.string().regex(/^[a-f0-9]{64}$/),pages:z.array(z.object({page:z.number().int().positive(),text:z.string().max(20000)}).strict()).min(1).max(300),ocrRequiredPages:z.array(z.number().int().positive()).max(300),ocrProcessedPages:z.array(z.number().int().positive()).max(5),inventoryComplete:z.literal(false),requiresHumanReview:z.literal(true)}).strict();
export function prepareWorkerDao(raw:unknown,expectedSha256:string){
 const input=schema.parse(raw);
 if(input.sha256!==expectedSha256)throw Error('Document digest mismatch');
 const pages=[...input.pages].sort((a,b)=>a.page-b.page);
 if(pages.some((p,i)=>p.page!==i+1)||pages.reduce((n,p)=>n+p.text.length,0)>2_000_000)throw Error('Invalid document pages');
 const required=new Set(input.ocrRequiredPages),processed=new Set(input.ocrProcessedPages);
 if(required.size!==input.ocrRequiredPages.length||processed.size!==input.ocrProcessedPages.length||[...required,...processed].some(p=>p>pages.length)||[...processed].some(p=>required.has(p)||!pages[p-1].text.trim())||pages.some(p=>!p.text.trim()&&!required.has(p.page)))throw Error('Invalid OCR coverage');
 if(required.size)return {ready:false as const,unresolvedPages:[...required].sort((a,b)=>a-b),inventoryComplete:false as const,requiresHumanReview:true as const};
 return {ready:true as const,...prepareDaoBatches(pages),requiresHumanReview:true as const};
}
