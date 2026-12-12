import { z } from 'zod';
import { companyRoles } from '@/lib/company-permissions';
import { db } from '@/lib/db';
import { changeMemberRole, getTeam, removeMember } from '@/lib/team-repository';
import { readRoute, writeRoute } from '@/lib/tenant-route';

export const dynamic = 'force-dynamic';

const id = z.string().trim().min(1).max(200);
const role = z.enum(companyRoles);

export const GET = readRoute(z.object({ companyId: id }).strict(), (input, session) => getTeam(db, session.userId, input.companyId));
export const PATCH = writeRoute(z.object({ companyId: id, userId: id, expectedRole: role, role }).strict(), (input, session) => changeMemberRole(db, session.userId, input), { maxBytes: 4096 });
export const DELETE = writeRoute(z.object({ companyId: id, userId: id }).strict(), (input, session) => removeMember(db, session.userId, input), { maxBytes: 4096 });
