import type { Metadata } from 'next';
import { CompanyProfileForm } from '@/components/company-profile-form';
import { requirePageSession } from '@/lib/page-session';

export const metadata: Metadata = { title: 'Profil d’entreprise' };
export default async function Page() {
  await requirePageSession();
  return <CompanyProfileForm />;
}
