export const weights = { domain:25, administration:20, technical:15, references:10, financial:10, personnel:5, profitability:5, preparation:5, geography:5 } as const;
export type Criterion = keyof typeof weights;
export type Assessment = { value: number; evidence: string };
export type Eligibility = 'eligible' | 'ineligible' | 'unknown';
export function scoreOpportunity(criteria: Partial<Record<Criterion, Assessment>>, eligibility: Eligibility) {
  if (!['eligible','ineligible','unknown'].includes(eligibility)) throw new Error('Invalid eligibility');
  let score = 0, coverage = 0;
  const missing: Criterion[] = [];
  for (const key of Object.keys(weights) as Criterion[]) {
    const item = criteria[key];
    if (!item) { missing.push(key); continue; }
    if (!Number.isFinite(item.value) || item.value < 0 || item.value > 100 || typeof item.evidence !== 'string' || !item.evidence.trim()) throw new Error('Invalid criterion: '+key);
    score += item.value * weights[key] / 100;
    coverage += weights[key];
  }
  score = Math.round(score * 100) / 100;
  const decision = eligibility === 'ineligible' ? 'NO_GO' : eligibility === 'unknown' || missing.length ? 'REVIEW' : score >= 85 ? 'GO' : score >= 75 ? 'CONDITIONAL_GO' : score >= 65 ? 'REVIEW' : 'NO_GO';
  return { score, coverage, missing, decision, policyVersion: '1' as const };
}
