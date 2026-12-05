export type RequirementCheck = { id:string; mandatory:boolean; status:'met'|'unmet'|'unknown'; evidenceId?:string };
export function evaluateCompliance(checks: readonly RequirementCheck[]) {
  const ids = new Set<string>();
  const blockers:string[] = [], pending:string[] = [];
  for(const item of checks) {
    if(!item.id.trim() || ids.has(item.id) || typeof item.mandatory !== 'boolean' || !['met','unmet','unknown'].includes(item.status)) throw new Error('Invalid requirement');
    ids.add(item.id);
    if(item.mandatory && item.status==='unmet') blockers.push(item.id);
    else if(item.mandatory && (item.status==='unknown' || !item.evidenceId?.trim())) pending.push(item.id);
  }
  return { eligibility: blockers.length ? 'ineligible' as const : !checks.some(c=>c.mandatory) || pending.length ? 'unknown' as const : 'eligible' as const, blockers, pending };
}
