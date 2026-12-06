import type { PrismaClient } from '@prisma/client';
import { hashPassword,verifyPassword } from './password';
// Restricted provisioning service only. Never expose as an unauthenticated route.
export async function provisionCredential(db:PrismaClient,verifiedUserId:string,password:string){
 if(!verifiedUserId.trim())throw new Error('Verified identity required');
 const passwordHash=await hashPassword(password);
 await db.passwordCredential.create({data:{userId:verifiedUserId,passwordHash}});
}
export async function verifyCredential(db:PrismaClient,userId:string,password:string){
 const credential=await db.passwordCredential.findUnique({where:{userId},select:{passwordHash:true}});
 return credential?verifyPassword(password,credential.passwordHash):false;
}
