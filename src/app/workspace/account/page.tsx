import type { Metadata } from 'next';
import { PasswordForm } from '@/components/account/password-form';
import { PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Mon compte' };

export default async function Page() {
  const { userId } = await requirePageSession();
  const { email } = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  return (
    <WorkspacePage>
      <PageHeader title="Mon compte" />
      <Panel title="Changer mon mot de passe" description="Vos autres appareils seront déconnectés. Celui-ci restera connecté.">
        <PasswordForm email={email} />
      </Panel>
    </WorkspacePage>
  );
}
