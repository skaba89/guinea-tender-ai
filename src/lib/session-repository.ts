import type { PrismaClient } from '@prisma/client';
import { issueSessionToken, sessionDigest, sessionIsActive } from './session-token';

const TTL_MS = 8 * 60 * 60 * 1000;
// Only call issuance after verified authentication (including required MFA).
export async function createAuthenticatedSession(db: PrismaClient, verifiedUserId:string) {
  if (!verifiedUserId.trim()) throw new Error('Verified identity required');
  const {token,digest}=issueSessionToken();
  const expiresAt=new Date(Date.now()+TTL_MS);
  await db.authSession.create({data:{userId:verifiedUserId,tokenDigest:digest,expiresAt}});
  return {token,expiresAt};
}
export async function resolveSession(db: PrismaClient, token:string, now=new Date()) {
  let digest:string;
  try {digest=sessionDigest(token)} catch {return null}
  const session=await db.authSession.findUnique({where:{tokenDigest:digest},select:{id:true,userId:true,expiresAt:true,revokedAt:true}});
  return session && sessionIsActive(session,now) ? {sessionId:session.id,userId:session.userId} : null;
}
export async function revokeSession(db: PrismaClient, token:string) {
  let digest:string;
  try {digest=sessionDigest(token)} catch {return false}
  const result=await db.authSession.updateMany({where:{tokenDigest:digest,revokedAt:null},data:{revokedAt:new Date()}});
  return result.count===1;
}
