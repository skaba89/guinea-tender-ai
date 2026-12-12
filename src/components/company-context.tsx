'use client';
import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { COMPANY_COOKIE } from '@/lib/company-cookie';
import { canAccessCompany, type CompanyPermission } from '@/lib/company-permissions';

// The company chosen in the workspace shell, shared by every /workspace page:
//
//   const { companyId, company, can } = useCompany();
//
// Pages do not show their own company selector. The shell remounts the page when the
// company changes, so no state of the previous company can stay on screen.
export type CompanyOption = { id: string; legalName: string; role: string };

type CompanyContextValue = {
  companies: CompanyOption[];
  company: CompanyOption | null;
  /** Empty string when the account has no company yet. */
  companyId: string;
  /** For display only (hide or disable an action). The server decides. */
  can: (permission: CompanyPermission) => boolean;
  selectCompany: (companyId: string) => void;
};

const CompanyContext = createContext<CompanyContextValue | null>(null);

export function CompanyProvider({ companies, initialCompanyId, children }: {
  companies: CompanyOption[]; initialCompanyId: string; children: React.ReactNode;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState(initialCompanyId);
  const company = companies.find(item => item.id === selected) ?? companies[0] ?? null;

  const selectCompany = useCallback((companyId: string) => {
    // Not a credential: membership is checked on the server for every request.
    document.cookie = `${COMPANY_COOKIE}=${encodeURIComponent(companyId)}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
    setSelected(companyId);
    router.refresh();
  }, [router]);

  const value = useMemo<CompanyContextValue>(() => ({
    companies, company, companyId: company?.id ?? '', selectCompany,
    can: permission => !!company && canAccessCompany({
      userId: 'self', companyId: company.id, permission,
      membership: { userId: 'self', companyId: company.id, role: company.role },
    }),
  }), [companies, company, selectCompany]);

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

export function useCompany() {
  const value = useContext(CompanyContext);
  if (!value) throw new Error('useCompany must be used inside /workspace');
  return value;
}
