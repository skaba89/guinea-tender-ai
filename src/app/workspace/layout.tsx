import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { WorkspaceShell } from '@/components/workspace-shell';
import { COMPANY_COOKIE } from '@/lib/company-cookie';
import { db } from '@/lib/db';
import { requirePageSession } from '@/lib/page-session';
import { withUserScope } from '@/lib/tenant-scope';

export const metadata: Metadata = { title: { default: 'Espace entreprise', template: '%s · Tender360 Africa' }, robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  const { userId } = await requirePageSession();
  const [user, memberships] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
    withUserScope(db, userId, tx => tx.companyMembership.findMany({
      where: { userId }, select: { role: true, company: { select: { id: true, legalName: true } } },
      orderBy: { company: { legalName: 'asc' } },
    })),
  ]);
  const companies = memberships.map(({ role, company }) => ({ ...company, role }));
  const saved = (await cookies()).get(COMPANY_COOKIE)?.value;
  const initialCompanyId = (companies.find(company => company.id === saved) ?? companies[0])?.id ?? '';
  return <WorkspaceShell companies={companies} initialCompanyId={initialCompanyId} userName={user?.name ?? user?.email ?? ''}>{children}</WorkspaceShell>;
}
