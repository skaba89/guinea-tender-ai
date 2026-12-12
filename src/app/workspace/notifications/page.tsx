import type { Metadata } from 'next';
import { NotificationsPage } from '@/components/notifications/notifications-page';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Notifications' };

export default async function Page() {
  const { userId } = await requirePageSession();
  return <NotificationsPage userId={userId} />;
}
