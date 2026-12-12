import type { Metadata } from 'next';
import { InvitationForm } from '@/components/team/invitation-form';

export const metadata: Metadata = { title: 'Invitation', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function InvitationPage() {
  return <InvitationForm />;
}
