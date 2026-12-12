import type { PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

const WINDOW_MS = 600_000;
// Attempts per fixed window, by the part of the scope before ":".
const limits: Record<string, number> = { global: 100, account: 5, client: 30, 'account-client': 5, 'account-total': 50 };

export async function reserveLoginAttempt(db: PrismaClient, scope: string, key: Buffer, now = new Date()) {
  const limit = limits[scope.split(':', 1)[0]];
  if (key.length !== 32 || !limit || !Number.isFinite(now.getTime())) throw new Error('Invalid attempt context');
  const window = Math.floor(now.getTime() / WINDOW_MS);
  const id = createHmac('sha256', key).update(JSON.stringify([scope, window])).digest('hex');
  await db.loginAttempt.upsert({ where: { id }, create: { id, count: 0, expiresAt: new Date((window + 1) * WINDOW_MS) }, update: {} });
  const result = await db.loginAttempt.updateMany({ where: { id, count: { lt: limit } }, data: { count: { increment: 1 } } });
  return result.count === 1;
}

/**
 * Network that sent the request, or null when it cannot be known. The header is only
 * read when TRUST_PROXY_CLIENT_IP says that a reverse proxy writes it: its last value
 * is the one added by that proxy, the others come from the visitor.
 */
export function clientNetwork(forwardedFor: string | null, trusted = process.env.TRUST_PROXY_CLIENT_IP === 'true') {
  if (!trusted) return null;
  const address = (forwardedFor ?? '').split(',').at(-1)!.trim().toLowerCase().replace(/^::ffff:(?=\d+\.)/, '');
  if (isIP(address) === 4) return address;
  if (isIP(address) !== 6) return null;
  // One IPv6 subscriber holds a whole /64.
  const [head, tail] = address.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) groups.push(...Array(Math.max(0, 8 - groups.length - (tail ? tail.split(':').length : 0))).fill('0'), ...(tail ? tail.split(':') : []));
  return groups.slice(0, 4).map(group => parseInt(group, 16).toString(16)).join(':') + '::/64';
}

/**
 * Without a known network, one budget is shared by everybody: safe, but a visitor can
 * exhaust it. With it, each network has its own budgets, so a visitor only blocks
 * themselves. The account total still bounds an attack spread over many networks.
 */
export async function reserveLogin(db: PrismaClient, email: string, network: string | null, key: Buffer, now = new Date()) {
  const scopes = network
    ? [`client:${network}`, `account-client:${network}:${email}`, `account-total:${email}`]
    : ['global', `account:${email}`];
  for (const scope of scopes) if (!await reserveLoginAttempt(db, scope, key, now)) return false;
  return true;
}
