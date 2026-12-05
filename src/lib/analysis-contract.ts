import { z } from 'zod';

const shortText = z.string().trim().min(1).max(4000);
export const analysisSchema = z.object({
  summary: shortText,
  score: z.number().finite().min(0).max(100),
  recommendation: z.enum(['SOUMETTRE', 'NE PAS SOUMETTRE', 'À ÉVALUER']),
  keywords: z.array(shortText).max(30),
  strengths: z.array(shortText).max(30).optional(),
  risks: z.array(shortText).max(30).optional(),
  budgetAnalysis: shortText.optional(),
}).strict();

export function parseAnalysis(content: unknown) {
  if (typeof content !== 'string' || content.length > 100000) return null;
  try { return analysisSchema.parse(JSON.parse(content)); } catch { return null; }
}
