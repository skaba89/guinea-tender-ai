import type { Metadata } from 'next';
import { OfflineWorkspace } from '@/components/offline/offline-workspace';

// Prerendered and identical for everyone: the service worker stores this page. It
// must never contain company data nor depend on the session.
export const dynamic = 'force-static';
export const metadata: Metadata = { title: 'Travail hors connexion · Tender360 Africa', robots: { index: false } };

export default function OfflinePage() {
  return <OfflineWorkspace />;
}
