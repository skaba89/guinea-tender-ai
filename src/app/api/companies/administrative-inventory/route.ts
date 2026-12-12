import { z } from 'zod';
import { db } from '@/lib/db';
import { writeRoute } from '@/lib/tenant-route';
import { vaultKindIds } from '@/lib/vault-kinds';
import { assessVault } from '@/lib/vault-repository';

const kinds = z.array(z.enum(vaultKindIds)).max(vaultKindIds.length).refine(list => new Set(list).size === list.length);
const schema = z.object({ companyId: z.string().trim().min(1).max(200), requiredKinds: kinds }).strict();

/** Required kinds against the files held in the vault, no longer against dates typed by the user. */
export const POST = writeRoute(schema, ({ companyId, requiredKinds }, session) => assessVault(db, session.userId, companyId, requiredKinds));
