import type { Metadata } from 'next';
import { OfflineWorkspace } from '@/components/offline/offline-workspace';

// Identical for everyone: the service worker stores this page with its headers. It must
// never contain company data nor depend on the session. Do not force it to be static: the
// Content-Security-Policy gives each answer its own nonce, which its scripts must carry.
export const metadata: Metadata = { title: 'Travail hors connexion', robots: { index: false } };

export default function OfflinePage() {
  return <OfflineWorkspace />;
}
