'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useAction } from '@/components/bids/use-action';
import { useCompany } from '@/components/company-context';
import { FormError, QueryError } from '@/components/form-parts';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { EmptyState, LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { api } from '@/lib/api-client';
import { formatInstant } from '@/lib/labels';

type Channel = 'email' | 'whatsapp';
type Attempt = { attempt: number; outcome: string; errorCode: string | null; createdAt: string };
type Settings = {
  email: string; phone: string; templates: string[];
  channels: { channel: Channel; available: boolean }[];
  enabled: { channel: string; template: string }[];
  history: { id: string; channel: string; template: string; status: string; subject: string; scheduledFor: string; createdAt: string; attempts: Attempt[] }[];
};

const channelLabels: Record<string, string> = { email: 'E-mail', whatsapp: 'WhatsApp' };
const templateLabels: Record<string, { title: string; text: string }> = {
  deadline_reminder: { title: 'Dates limites des avis', text: 'Sept jours, trois jours et un jour avant, pour les candidatures de l’entreprise et vos avis favoris.' },
  internal_deadline: { title: 'Échéances internes et tâches', text: 'Trois jours avant, la veille et le jour même, pour les candidatures dont vous êtes responsable et vos tâches.' },
  new_opportunity: { title: 'Nouvelles opportunités', text: 'Un résumé par jour au plus, avec les avis qui correspondent au profil de l’entreprise.' },
  document_expiring: { title: 'Pièces du coffre à renouveler', text: 'Trente, quinze et sept jours avant l’expiration, puis le jour même.' },
};
const statusLabels: Record<string, string> = { pending: 'En attente', sent: 'Remis au service d’envoi', failed: 'Échec définitif', cancelled: 'Non envoyé' };
const reasonLabels: Record<string, string> = { consent_withdrawn: 'consentement retiré', access_withdrawn: 'accès retiré', too_late: 'échéance dépassée', no_destination: 'numéro manquant' };

export function NotificationsPage({ userId }: { userId: string }) {
  return (
    <WorkspacePage className="max-w-5xl">
      <PageHeader title="Notifications" description="Choisissez les rappels que vous acceptez de recevoir. Ces choix ne concernent que vous, dans cette entreprise." />
      <Content userId={userId} />
    </WorkspacePage>
  );
}

function Content({ userId }: { userId: string }) {
  const { companyId } = useCompany();
  const settings = useQuery({ queryKey: ['notifications', userId, companyId], queryFn: ({ signal }) => api<Settings>(`/api/notifications/preferences?companyId=${encodeURIComponent(companyId)}`, { signal }) });
  if (settings.isPending) return <LoadingState />;
  if (settings.isError) return <QueryError error={settings.error} retry={settings.refetch} />;
  return (
    <>
      <Preferences companyId={companyId} settings={settings.data} reload={settings.refetch} />
      <History settings={settings.data} />
    </>
  );
}

function Preferences({ companyId, settings, reload }: { companyId: string; settings: Settings; reload: () => Promise<unknown> }) {
  const [phone, setPhone] = useState(settings.phone);
  const { busy, error, run } = useAction(reload);
  const isOn = (channel: Channel, template: string) => settings.enabled.some(row => row.channel === channel && row.template === template);
  const closed = settings.channels.filter(item => !item.available).map(item => channelLabels[item.channel]);

  function choose(channel: Channel, template: string, enabled: boolean) {
    void run(() => api('/api/notifications/preferences', { method: 'POST', body: { companyId, channel, template, enabled, ...(channel === 'whatsapp' && enabled && phone ? { phone: phone.replace(/[\s.-]/g, '') } : {}) } }));
  }
  return (
    <Panel title="Rappels" description={`Les e-mails sont envoyés à ${settings.email}, l’adresse de votre compte.`}>
      <div className="space-y-5">
        {closed.length > 0 && <p className="rounded-md border bg-muted/50 p-3 text-sm">L’envoi par {closed.join(' et par ')} n’est pas activé sur ce service. Vos choix sont enregistrés et s’appliqueront dès l’activation.</p>}
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor="whatsapp-phone">Numéro WhatsApp</Label>
          <Input id="whatsapp-phone" type="tel" autoComplete="tel" placeholder="+224620000000" value={phone} onChange={event => setPhone(event.target.value)} aria-describedby="whatsapp-help" />
          <p id="whatsapp-help" className="text-xs text-muted-foreground">Format international. Nécessaire pour activer un rappel WhatsApp, enregistré avec lui.</p>
        </div>
        <ul className="divide-y">
          {settings.templates.map(template => (
            <li key={template} className="flex flex-wrap items-center justify-between gap-4 py-4 last:pb-0">
              <div className="min-w-0 flex-1 basis-64"><p className="font-medium">{templateLabels[template].title}</p><p className="text-sm text-muted-foreground">{templateLabels[template].text}</p></div>
              <div className="flex gap-6">
                {settings.channels.map(({ channel }) => (
                  <label key={channel} className="flex items-center gap-2 text-sm">
                    <Switch checked={isOn(channel, template)} disabled={busy} onCheckedChange={checked => choose(channel, template, checked)} aria-label={`${templateLabels[template].title} par ${channelLabels[channel]}`} />
                    {channelLabels[channel]}
                  </label>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">Activer un rappel vaut consentement à le recevoir. Le désactiver arrête aussi les envois en attente.</p>
        <FormError message={error} />
      </div>
    </Panel>
  );
}

function History({ settings }: { settings: Settings }) {
  return (
    <Panel title="Historique" description="Les cinquante derniers rappels. « Remis au service d’envoi » ne prouve pas la lecture.">
      {settings.history.length === 0 ? <EmptyState icon={Bell} title="Aucun rappel">Les rappels apparaissent ici dès qu’une échéance approche.</EmptyState> : (
        <ul className="divide-y">
          {settings.history.map(item => {
            const last = item.attempts.at(-1);
            return (
              <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="font-medium break-words">{item.subject}</p>
                  <p className="text-muted-foreground">
                    {channelLabels[item.channel] ?? item.channel} · {formatInstant(last?.createdAt ?? item.createdAt)}
                    {item.attempts.length > 1 && ` · ${item.attempts.length} tentatives`}
                    {item.status === 'pending' && last && ` · nouvel essai vers ${formatInstant(item.scheduledFor)}`}
                    {item.status === 'cancelled' && last?.errorCode && ` · ${reasonLabels[last.errorCode] ?? last.errorCode}`}
                    {item.status === 'failed' && last?.errorCode && ` · code ${last.errorCode}`}
                  </p>
                </div>
                <Badge variant={item.status === 'failed' ? 'destructive' : item.status === 'sent' ? 'default' : 'secondary'}>{statusLabels[item.status] ?? item.status}</Badge>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
