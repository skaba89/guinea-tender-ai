import { randomBytes, createHash } from 'node:crypto';
export function issueSessionToken() {
  const token=randomBytes(32).toString('base64url');
  return {token,digest:sessionDigest(token)};
}
export function sessionDigest(token:string) {
  if(!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('Invalid session token');
  return createHash('sha256').update(token,'utf8').digest('hex');
}
export function sessionIsActive(session:{expiresAt:Date;revokedAt:Date|null},now:Date) {
  return Number.isFinite(now.getTime()) && session.revokedAt===null && session.expiresAt.getTime()>now.getTime();
}
