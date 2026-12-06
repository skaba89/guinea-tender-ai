import type { PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';
// Fixed windows, account and global budgets. A trusted edge must additionally limit IP traffic.
export async function reserveLoginAttempt(db:PrismaClient,scope:string,key:Buffer,now=new Date()){
 if(key.length!==32||!scope.trim()||!Number.isFinite(now.getTime()))throw new Error('Invalid attempt context');
 const window=Math.floor(now.getTime()/600000);
 const id=createHmac('sha256',key).update(JSON.stringify([scope,window])).digest('hex');
 const limit=scope==='global'?100:5;
 await db.loginAttempt.upsert({where:{id},create:{id,count:0,expiresAt:new Date((window+1)*600000)},update:{}});
 const result=await db.loginAttempt.updateMany({where:{id,count:{lt:limit}},data:{count:{increment:1}}});
 return result.count===1;
}
