import { z } from 'zod';
import { companyRoles } from '@/lib/company-permissions';
import { db } from '@/lib/db';
import { inviteMember, revokeInvitation } from '@/lib/team-repository';
import { writeRoute } from '@/lib/tenant-route';

const id = z.string().trim().min(1).max(200);

export const POST = writeRoute(z.object({ companyId: id, email: z.string().trim().email().max(254), role: z.enum(companyRoles) }).strict(), async (input, session) => {
  const { token, ...invitation } = await inviteMember(db, session.userId, input);
  // After the '#', the token reaches neither the server logs nor a Referer header.
  return { ...invitation, link: `${process.env.APP_ORIGIN}/invitation#${token}` };
}, { maxBytes: 4096, status: 201 });

export const DELETE = writeRoute(z.object({ companyId: id, invitationId: id }).strict(), (input, session) => revokeInvitation(db, session.userId, input), { maxBytes: 4096 });
