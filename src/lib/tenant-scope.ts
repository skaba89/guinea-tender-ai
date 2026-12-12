import type { Prisma, PrismaClient } from '@prisma/client';
import { canAccessCompany, type CompanyPermission } from './company-permissions';

// Every read or write of a company-owned table goes through this file. On
// PostgreSQL the runtime role is subject to row-level security, so a query made
// outside a scope returns nothing. SQLite (local development and unit tests) has
// no RLS: there the scope is only a transaction and the membership check stands alone.

export type TenantTx = Prisma.TransactionClient;
export class TenantForbiddenError extends Error {
  constructor() { super('Forbidden'); this.name = 'TenantForbiddenError'; }
}

type TxOptions = { isolationLevel?: Prisma.TransactionIsolationLevel; timeout?: number };
const usesPostgres = () => /^postgres(ql)?:/.test(process.env.DATABASE_URL ?? '');

// set_config(..., true) lasts for the transaction only, so a pooled connection
// never carries one company's scope into the next request.
async function scope(tx: TenantTx, values: { userId?: string; companyId?: string }) {
  if (!usesPostgres()) return;
  if (values.userId !== undefined) await tx.$queryRaw`SELECT set_config('app.user_id', ${values.userId}, true)`;
  if (values.companyId !== undefined) await tx.$queryRaw`SELECT set_config('app.company_id', ${values.companyId}, true)`;
}

function required(value: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 200) throw new Error('Missing tenant identity');
  return value;
}

/** Scope for rows a user owns directly: their memberships and the companies behind them. */
export function withUserScope<T>(db: PrismaClient, userId: string, work: (tx: TenantTx) => Promise<T>, options?: TxOptions) {
  required(userId);
  return db.$transaction(async tx => { await scope(tx, { userId }); return work(tx); }, options);
}

/**
 * Scope for a company the caller has ALREADY authorized in this request, or for a
 * trusted job. Prefer withTenant, which performs the check in the same transaction.
 */
export function withCompanyScope<T>(db: PrismaClient, companyId: string, work: (tx: TenantTx) => Promise<T>, options?: TxOptions) {
  required(companyId);
  return db.$transaction(async tx => { await scope(tx, { companyId }); return work(tx); }, options);
}

/** Checks the membership and runs the work in one transaction. userId must come from a verified session. */
export function withTenant<T>(
  db: PrismaClient, userId: string, companyId: string, permission: CompanyPermission,
  work: (tx: TenantTx) => Promise<T>, options?: TxOptions,
) {
  required(userId); required(companyId);
  return db.$transaction(async tx => {
    await scope(tx, { userId, companyId });
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } }, select: { userId: true, companyId: true, role: true } });
    if (!canAccessCompany({ userId, companyId, permission, membership })) throw new TenantForbiddenError();
    return work(tx);
  }, options);
}
