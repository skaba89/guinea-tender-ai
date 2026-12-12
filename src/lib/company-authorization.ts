import type { PrismaClient } from '@prisma/client';
import { canAccessCompany,type CompanyPermission } from './company-permissions';
import { withUserScope } from './tenant-scope';
// userId must come from a verified server-side session, not a request payload.
export async function authorizeCompany(db:PrismaClient,userId:string,companyId:string,permission:CompanyPermission) {
  if(!userId.trim()||!companyId.trim()) return false;
  const membership=await withUserScope(db,userId,tx=>tx.companyMembership.findUnique({where:{companyId_userId:{companyId,userId}},select:{userId:true,companyId:true,role:true}}));
  return canAccessCompany({userId,companyId,permission,membership});
}
