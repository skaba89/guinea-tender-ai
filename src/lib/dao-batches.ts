import { createHash } from 'node:crypto';
import type { DaoPage } from './dao-extraction';
export function prepareDaoBatches(pages:readonly DaoPage[]){
 if(!pages.length||pages.length>1000)throw new Error('Invalid page count');
 const ordered=[...pages].sort((a,b)=>a.page-b.page);
 let total=0;const batches:DaoPage[][]=[];let batch:DaoPage[]=[],size=0;
 for(let i=0;i<ordered.length;i++){
  const p=ordered[i];if(p.page!==i+1||typeof p.text!=='string'||!p.text.trim()||p.text.length>20000)throw new Error('Missing, duplicate or oversized text page');
  total+=p.text.length;if(total>2_000_000)throw new Error('Document too large');
  if(batch.length===30||size+p.text.length>80000){batches.push(batch);batch=[];size=0}
  batch.push({page:p.page,text:p.text});size+=p.text.length;
 }
 if(batch.length)batches.push(batch);
 return {fingerprint:createHash('sha256').update(JSON.stringify(ordered.map(p=>[p.page,p.text]))).digest('hex'),batches,pageCount:ordered.length,inventoryComplete:false as const};
}
