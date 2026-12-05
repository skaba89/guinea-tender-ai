export type CompanyPermission = 'company:read' | 'company:update' | 'members:manage' | 'bid:write' | 'bid:approve';
const grants: Readonly<Record<string, readonly CompanyPermission[]>> = Object.freeze({
  owner: ['company:read','company:update','members:manage','bid:write','bid:approve'],
  member: ['company:read','bid:write'],
  viewer: ['company:read'],
});
export function canAccessCompany(input: { userId:string; companyId:string; permission:CompanyPermission; membership: {userId:string;companyId:string;role:string} | null }) {
  const m=input.membership;
  if (!input.userId.trim() || !input.companyId.trim() || !m || m.userId!==input.userId || m.companyId!==input.companyId || !Object.hasOwn(grants,m.role)) return false;
  return grants[m.role].includes(input.permission);
}
