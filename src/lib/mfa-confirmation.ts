import type { PrismaClient } from '@prisma/client';
import { openMfaSecret } from './mfa-secret';
import { matchTotpStep } from './totp';
// Internal service: caller must verify recent authentication and enforce attempt limits.
export async function confirmPendingMfa(db:PrismaClient,userId:string,code:string,key:Buffer,nowSeconds=Math.floor(Date.now()/1000)){
 const factor=await db.mfaFactor.findUnique({where:{userId}});
 if(!factor||factor.enabled)return false;
 const step=matchTotpStep(openMfaSecret(factor.encryptedSecret,key,userId),code,nowSeconds,factor.lastAcceptedStep);
 if(step===null)return false;
 const result=await db.mfaFactor.updateMany({where:{userId,enabled:false,encryptedSecret:factor.encryptedSecret,OR:[{lastAcceptedStep:null},{lastAcceptedStep:{lt:step}}]},data:{enabled:true,lastAcceptedStep:step}});
 return result.count===1;
}
