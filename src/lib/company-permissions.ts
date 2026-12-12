export type CompanyPermission =
  | 'company:read' | 'company:update' | 'members:manage'
  | 'bid:write' | 'bid:approve'
  | 'vault:read' | 'vault:write'
  | 'finance:read' | 'finance:write'
  | 'billing:manage' | 'audit:read';
export const companyRoles = ['owner', 'approver', 'member', 'viewer'] as const;
export type CompanyRole = typeof companyRoles[number];
const grants: Readonly<Record<string, readonly CompanyPermission[]>> = Object.freeze({
  owner: ['company:read','company:update','members:manage','bid:write','bid:approve','vault:read','vault:write','finance:read','finance:write','billing:manage','audit:read'],
  // Approves work prepared by others; does not manage members, files or billing.
  approver: ['company:read','bid:write','bid:approve','vault:read','finance:read','audit:read'],
  member: ['company:read','bid:write','vault:read','vault:write','finance:read','finance:write'],
  // No access to administrative files nor to internal costs.
  viewer: ['company:read'],
});
export function canAccessCompany(input: { userId:string; companyId:string; permission:CompanyPermission; membership: {userId:string;companyId:string;role:string} | null }) {
  const m=input.membership;
  if (!input.userId.trim() || !input.companyId.trim() || !m || m.userId!==input.userId || m.companyId!==input.companyId || !Object.hasOwn(grants,m.role)) return false;
  return grants[m.role].includes(input.permission);
}
