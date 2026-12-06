import { z } from 'zod';
const id=z.string().trim().min(1).max(200);
export const proposalRequestSchema=z.object({companyId:id,requirements:z.array(z.object({id,title:z.string().trim().min(1).max(500),contentIds:z.array(id).max(30)}).strict()).min(1).max(300)}).strict().refine(v=>new Set(v.requirements.map(r=>r.id)).size===v.requirements.length&&new Set(v.requirements.flatMap(r=>r.contentIds)).size<=500);
