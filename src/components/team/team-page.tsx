'use client';

import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, UserMinus } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAction } from '@/components/bids/use-action';
import { useCompany } from '@/components/company-context';
import { fieldClass, FormError, QueryError } from '@/components/form-parts';
import { LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatInstant, roleDescriptions, roleLabels } from '@/lib/labels';

type Member = { userId: string; name: string | null; email: string; role: string; since: string };
type Invitation = { id: string; email: string; role: string; status: 'pending' | 'accepted' | 'revoked' | 'expired'; expiresAt: string };
type Team = { members: Member[]; invitations: Invitation[]; seatLimit: number; me: { userId: string; role: string; canManage: boolean } };

const invitationLabels = { pending: 'En attente', accepted: 'Acceptée', revoked: 'Révoquée', expired: 'Expirée' };

export function TeamPage({ userId }: { userId: string }) {
  return (
    <WorkspacePage className="max-w-5xl">
      <PageHeader title="Équipe" description="Membres de l’entreprise, rôles et invitations." />
      <TeamContent userId={userId} />
    </WorkspacePage>
  );
}

function TeamContent({ userId }: { userId: string }) {
  const { companyId } = useCompany();
  const team = useQuery({ queryKey: ['team', userId, companyId], queryFn: ({ signal }) => api<Team>(`/api/companies/members?companyId=${encodeURIComponent(companyId)}`, { signal }) });
  const { busy, error, run } = useAction(() => team.refetch());
  const [removing, setRemoving] = useState<Member | null>(null);
  if (team.isPending) return <LoadingState />;
  if (team.isError) return <QueryError error={team.error} retry={team.refetch} />;
  const { members, invitations, seatLimit, me } = team.data;
  const seats = members.length + invitations.filter(invitation => invitation.status === 'pending').length;

  return (
    <div className="space-y-6">
      <Panel title="Membres" description={me.canManage ? `${seats} place${seats > 1 ? 's' : ''} sur ${seatLimit}, invitations en attente comprises` : undefined}>
        <ul className="divide-y">
          {members.map(member => (
            <li key={member.userId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                <p className="truncate font-medium">{member.name ?? member.email}{member.userId === me.userId && <span className="font-normal text-muted-foreground"> (vous)</span>}</p>
                <p className="truncate text-sm text-muted-foreground">{member.email}</p>
              </div>
              {me.canManage ? (
                <div className="flex items-center gap-2">
                  <select aria-label={`Rôle de ${member.name ?? member.email}`} className={`${fieldClass} w-40`} value={member.role} disabled={busy}
                    onChange={event => { const role = event.target.value; void run(() => api('/api/companies/members', { method: 'PATCH', body: { companyId, userId: member.userId, expectedRole: member.role, role } })); }}>
                    {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                  <Button size="icon" variant="ghost" disabled={busy} aria-label={`Retirer ${member.name ?? member.email}`} title="Retirer de l’entreprise" onClick={() => setRemoving(member)}><UserMinus aria-hidden="true" /></Button>
                </div>
              ) : <Badge variant="secondary">{roleLabels[member.role] ?? member.role}</Badge>}
            </li>
          ))}
        </ul>
        <FormError message={error} />
      </Panel>

      {me.canManage && <InviteForm companyId={companyId} reload={() => team.refetch()} />}

      {me.canManage && invitations.length > 0 && (
        <Panel title="Invitations">
          <ul className="divide-y">
            {invitations.map(invitation => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate font-medium">{invitation.email}</p>
                  <p className="text-muted-foreground">{roleLabels[invitation.role] ?? invitation.role} · expire le {formatInstant(invitation.expiresAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={invitation.status === 'pending' ? 'default' : 'secondary'}>{invitationLabels[invitation.status]}</Badge>
                  {invitation.status === 'pending' && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => api('/api/companies/invitations', { method: 'DELETE', body: { companyId, invitationId: invitation.id } }))}>Révoquer</Button>}
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Ce que permet chaque rôle">
        <dl className="space-y-2 text-sm">
          {Object.entries(roleLabels).map(([role, label]) => <div key={role} className="sm:flex sm:gap-3"><dt className="w-32 shrink-0 font-medium">{label}</dt><dd className="text-muted-foreground">{roleDescriptions[role]}</dd></div>)}
        </dl>
      </Panel>

      <AlertDialog open={removing !== null} onOpenChange={open => { if (!open) setRemoving(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Retirer {removing?.name ?? removing?.email} ?</AlertDialogTitle>
            <AlertDialogDescription>L’accès est coupé immédiatement. Ses tâches ouvertes et ses candidatures en rédaction n’auront plus de responsable, et les invitations qu’elle ou il a créées sont révoquées.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const member = removing!; void run(() => api('/api/companies/members', { method: 'DELETE', body: { companyId, userId: member.userId } })); }}>Retirer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function InviteForm({ companyId, reload }: { companyId: string; reload: () => Promise<unknown> }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const [created, setCreated] = useState<{ link: string; email: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const { busy, error, run } = useAction(reload);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setCreated(null);
    setCopied(false);
    const saved = await run(async () => setCreated(await api('/api/companies/invitations', { method: 'POST', body: { companyId, email, role } })));
    if (saved) setEmail('');
  }
  async function copy() {
    try { await navigator.clipboard.writeText(created!.link); setCopied(true); } catch { setCopied(false); }
  }

  return (
    <Panel title="Inviter une personne" description="Aucun e-mail n’est envoyé : vous recevez un lien à transmettre vous-même. Il sert une seule fois et expire après sept jours.">
      <div className="space-y-4">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-60 space-y-1.5"><Label htmlFor="invite-email">Adresse e-mail</Label><Input id="invite-email" type="email" required maxLength={254} autoComplete="off" value={email} onChange={event => setEmail(event.target.value)} /></div>
          <div className="w-40 space-y-1.5"><Label htmlFor="invite-role">Rôle</Label><select id="invite-role" className={fieldClass} value={role} onChange={event => setRole(event.target.value)}>{Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
          <Button type="submit" disabled={busy}>Créer le lien</Button>
        </form>
        <FormError message={error} />
        {created && (
          <div role="status" className="space-y-2 rounded-md border bg-muted/40 p-4 text-sm">
            <p>Lien pour <strong>{created.email}</strong>, valable jusqu’au {formatInstant(created.expiresAt)}. Il n’est affiché qu’une fois : toute personne qui le détient peut répondre à l’invitation.</p>
            <div className="flex gap-2">
              <Input readOnly aria-label="Lien d’invitation" value={created.link} onFocus={event => event.target.select()} />
              <Button type="button" variant="outline" onClick={copy}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? 'Copié' : 'Copier'}</Button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}
