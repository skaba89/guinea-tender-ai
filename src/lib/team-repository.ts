import type { PrismaClient } from '@prisma/client';
import { recordAudit } from './audit-log';
import { openTaskStatuses } from './bid-review';
import { canAccessCompany, type CompanyRole } from './company-permissions';
import { issueSessionToken } from './session-token';
import { planPolicy } from './plan-entitlements';
import { HttpError } from './tenant-route';
import { withTenant, type TenantTx } from './tenant-scope';

const INVITATION_DAYS = 7;

const pendingInvitation = (companyId: string, now: Date) => ({ companyId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } });

/** Seats of the active plan. Without an active subscription the smallest plan applies. */
export async function seatLimit(tx: TenantTx, companyId: string, now = new Date()) {
  const subscription = await tx.companySubscription.findUnique({ where: { companyId } });
  const active = subscription && ['active', 'trial'].includes(subscription.status) && subscription.validUntil > now && Object.hasOwn(planPolicy, subscription.plan);
  return active ? planPolicy[subscription.plan as keyof typeof planPolicy].members : planPolicy.starter.members;
}

/**
 * Membership changes of one company run one after the other: the row lock taken here
 * is what keeps two owners from removing each other at the same instant.
 */
export async function lockMembers(tx: TenantTx, companyId: string) {
  await tx.company.update({ where: { id: companyId }, data: { updatedAt: new Date() } });
}

async function lockAsManager(tx: TenantTx, companyId: string, userId: string) {
  await lockMembers(tx, companyId);
  const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
  if (!canAccessCompany({ userId, companyId, permission: 'members:manage', membership })) throw new HttpError(403, 'Votre rôle vient de changer.');
}

async function assertAnotherOwner(tx: TenantTx, companyId: string, userId: string) {
  const others = await tx.companyMembership.count({ where: { companyId, role: 'owner', userId: { not: userId } } });
  if (others === 0) throw new HttpError(409, 'L’entreprise doit toujours garder au moins un propriétaire.');
}

export function getTeam(db: PrismaClient, userId: string, companyId: string) {
  return withTenant(db, userId, companyId, 'company:read', async tx => {
    const now = new Date();
    const memberships = await tx.companyMembership.findMany({ where: { companyId }, include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: 'asc' } });
    const me = memberships.find(membership => membership.userId === userId)!;
    const canManage = canAccessCompany({ userId, companyId, permission: 'members:manage', membership: me });
    const invitations = canManage
      ? await tx.companyInvitation.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, email: true, role: true, invitedBy: true, expiresAt: true, acceptedAt: true, revokedAt: true, createdAt: true } })
      : [];
    return {
      members: memberships.map(membership => ({ userId: membership.userId, name: membership.user.name, email: membership.user.email, role: membership.role, since: membership.createdAt })),
      invitations: invitations.map(invitation => ({
        ...invitation,
        status: invitation.acceptedAt ? 'accepted' : invitation.revokedAt ? 'revoked' : invitation.expiresAt <= now ? 'expired' : 'pending',
      })),
      seatLimit: await seatLimit(tx, companyId, now),
      me: { userId, role: me.role, canManage },
    };
  });
}

export function changeMemberRole(db: PrismaClient, actorId: string, input: { companyId: string; userId: string; expectedRole: string; role: CompanyRole }) {
  const { companyId, userId } = input;
  return withTenant(db, actorId, companyId, 'members:manage', async tx => {
    await lockAsManager(tx, companyId, actorId);
    if (input.expectedRole === 'owner' && input.role !== 'owner') await assertAnotherOwner(tx, companyId, userId);
    const changed = await tx.companyMembership.updateMany({ where: { companyId, userId, role: input.expectedRole }, data: { role: input.role } });
    if (changed.count !== 1) throw new HttpError(409, 'Ce membre a été modifié ou retiré entre-temps.');
    await recordAudit(tx, { companyId, actorId, entityType: 'member', entityId: userId, action: 'member.role_changed', details: { from: input.expectedRole, to: input.role } });
    return { userId, role: input.role };
  });
}

/** Removes access at once: every request checks the membership. Open work is released. */
export function removeMember(db: PrismaClient, actorId: string, input: { companyId: string; userId: string }) {
  const { companyId, userId } = input;
  return withTenant(db, actorId, companyId, 'members:manage', async tx => {
    await lockAsManager(tx, companyId, actorId);
    const membership = await tx.companyMembership.findUnique({ where: { companyId_userId: { companyId, userId } } });
    if (!membership) throw new HttpError(404, 'Ce membre a déjà été retiré.');
    if (membership.role === 'owner') await assertAnotherOwner(tx, companyId, userId);

    await tx.companyMembership.delete({ where: { companyId_userId: { companyId, userId } } });
    const tasks = await tx.bidTask.updateMany({ where: { companyId, assigneeId: userId, status: { in: openTaskStatuses } }, data: { assigneeId: null, version: { increment: 1 } } });
    const drafts = await tx.bidDraft.updateMany({ where: { companyId, responsibleId: userId, stage: 'drafting' }, data: { responsibleId: null, version: { increment: 1 } } });
    await tx.notificationPreference.deleteMany({ where: { companyId, userId } });
    const invitations = await tx.companyInvitation.updateMany({ where: { ...pendingInvitation(companyId, new Date()), invitedBy: userId }, data: { revokedAt: new Date() } });
    await recordAudit(tx, { companyId, actorId, entityType: 'member', entityId: userId, action: 'member.removed', details: { role: membership.role, releasedTasks: tasks.count, releasedDrafts: drafts.count, revokedInvitations: invitations.count } });
    return { userId };
  });
}

/** The token is returned once and only its digest is stored. A new invitation replaces the previous one. */
export function inviteMember(db: PrismaClient, actorId: string, input: { companyId: string; email: string; role: CompanyRole }) {
  const { companyId, role } = input;
  const email = input.email.toLowerCase();
  return withTenant(db, actorId, companyId, 'members:manage', async tx => {
    await lockAsManager(tx, companyId, actorId);
    if (await tx.companyMembership.findFirst({ where: { companyId, user: { email } } })) throw new HttpError(409, 'Cette personne est déjà membre.');
    const now = new Date();
    await tx.companyInvitation.updateMany({ where: { ...pendingInvitation(companyId, now), email }, data: { revokedAt: now } });
    const used = await tx.companyMembership.count({ where: { companyId } }) + await tx.companyInvitation.count({ where: pendingInvitation(companyId, now) });
    const limit = await seatLimit(tx, companyId, now);
    if (used >= limit) throw new HttpError(409, `Limite de ${limit} places atteinte, invitations en attente comprises.`);

    const { token, digest } = issueSessionToken();
    const expiresAt = new Date(now.getTime() + INVITATION_DAYS * 86400000);
    const invitation = await tx.companyInvitation.create({ data: { companyId, email, role, tokenDigest: digest, invitedBy: actorId, expiresAt } });
    await recordAudit(tx, { companyId, actorId, entityType: 'invitation', entityId: invitation.id, action: 'invitation.created', details: { role } });
    return { id: invitation.id, email, role, expiresAt, token };
  });
}

export function revokeInvitation(db: PrismaClient, actorId: string, input: { companyId: string; invitationId: string }) {
  return withTenant(db, actorId, input.companyId, 'members:manage', async tx => {
    const revoked = await tx.companyInvitation.updateMany({ where: { id: input.invitationId, companyId: input.companyId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    if (revoked.count !== 1) throw new HttpError(409, 'Cette invitation n’est plus en attente.');
    await recordAudit(tx, { companyId: input.companyId, actorId, entityType: 'invitation', entityId: input.invitationId, action: 'invitation.revoked' });
    return { id: input.invitationId };
  });
}
