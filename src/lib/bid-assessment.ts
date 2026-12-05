import { evaluateCompliance, type RequirementCheck } from './compliance';
import { scoreOpportunity, type Assessment, type Criterion } from './scoring';

export function assessBid(input: {
  criteria: Partial<Record<Criterion, Assessment>>;
  requirements: readonly RequirementCheck[];
  requirementInventoryComplete: boolean;
}) {
  const compliance = evaluateCompliance(input.requirements);
  const eligibility = compliance.eligibility === 'ineligible' ? 'ineligible' :
    input.requirementInventoryComplete === true ? compliance.eligibility : 'unknown';
  return { ...scoreOpportunity(input.criteria, eligibility), eligibility,
    blockers: compliance.blockers, pending: compliance.pending };
}
