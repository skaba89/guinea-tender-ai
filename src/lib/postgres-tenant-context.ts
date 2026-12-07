import type {PrismaClient,Prisma} from '@prisma/client';
import {canAccessCompany,type CompanyPermission} from './company-permissions';
// PostgreSQL only. Caller supplies an authenticated user identity, never request-provided role.
export async function withPostgresTenant<T>(db:PrismaClient,userId:string,companyId:string,permission:CompanyPermission,work:(tx:Prisma.TransactionClient)=>Promise<T>){
 if(!userId.trim()||!companyId.trim())throw Error('Missing tenant identity');
 return db.$transaction(async tx=>{
 const membership=await tx.companyMembership.findUnique({where:{companyId_userId:{companyId,userId}}});
 if(!canAccessCompany({userId,companyId,permission,membership}))throw Error('Forbidden');
 await tx.$queryRaw`SELECT set_config('app.company_id', ${companyId}, true)`;
 return work(tx);
 });
}
