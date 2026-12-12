'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Building2, LogOut, UserRound } from 'lucide-react';
import { Brand } from '@/components/brand';
import { CompanyProvider, useCompany, type CompanyOption } from '@/components/company-context';
import { OfflineSyncIndicator } from '@/components/offline-sync-indicator';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger, useSidebar,
} from '@/components/ui/sidebar';
import { EmptyState, PageHeader, WorkspacePage } from '@/components/workspace-ui';
import { activeWorkspacePage, workspaceHref, workspaceSections } from '@/lib/workspace-navigation';

function WorkspaceSidebar({ userName }: { userName: string }) {
  const { can } = useCompany();
  const { setOpenMobile } = useSidebar();
  const active = activeWorkspacePage(usePathname());
  return (
    <Sidebar>
      <nav aria-label="Espace entreprise" className="flex min-h-0 flex-1 flex-col">
        <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-4">
          <Link href="/workspace" onClick={() => setOpenMobile(false)} className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"><Brand /></Link>
        </SidebarHeader>
        <SidebarContent>
          {workspaceSections.map(section => {
            const links = section.links.filter(link => !link.permission || can(link.permission));
            if (!links.length) return null;
            return (
              <SidebarGroup key={section.title}>
                <SidebarGroupLabel>{section.title}</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {links.map(({ page, label, icon: Icon }) => (
                      <SidebarMenuItem key={page}>
                        <SidebarMenuButton asChild isActive={page === active}>
                          <Link href={workspaceHref(page)} aria-current={page === active ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                            <Icon aria-hidden="true" /><span>{label}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            );
          })}
        </SidebarContent>
        <SidebarFooter className="border-t border-sidebar-border">
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild size="lg" isActive={active === 'account'}>
                <Link href="/workspace/account" aria-current={active === 'account' ? 'page' : undefined} onClick={() => setOpenMobile(false)}>
                  <UserRound aria-hidden="true" />
                  <span className="min-w-0"><span className="block truncate" title={userName}>{userName}</span><span className="block text-xs">Mon compte</span></span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </nav>
    </Sidebar>
  );
}

function CompanySelect() {
  const { companies, company, selectCompany } = useCompany();
  if (!company) return <p className="truncate text-sm text-muted-foreground">Aucune entreprise</p>;
  if (companies.length === 1) return <p className="truncate text-sm font-medium" title={company.legalName}>{company.legalName}</p>;
  return (
    <Select value={company.id} onValueChange={selectCompany}>
      <SelectTrigger aria-label="Entreprise active" className="w-full max-w-72 min-w-0 bg-background"><SelectValue /></SelectTrigger>
      <SelectContent>
        {companies.map(item => <SelectItem key={item.id} value={item.id}>{item.legalName}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function LogoutButton() {
  const router = useRouter();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  async function logout() {
    setState('busy');
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error();
      router.replace('/login');
      router.refresh();
    } catch { setState('failed'); }
  }
  return (
    <div className="flex items-center gap-2">
      {state === 'failed' && <p role="alert" className="text-sm text-destructive">Déconnexion non confirmée.</p>}
      <Button type="button" variant="ghost" size="sm" onClick={logout} disabled={state === 'busy'}>
        <LogOut aria-hidden="true" /><span className="sr-only sm:not-sr-only">Déconnexion</span>
      </Button>
    </div>
  );
}

// Pages that make sense before the account belongs to a company.
const withoutCompany = new Set(['settings', 'invitation']);

/**
 * Remounts the page when the company changes: nothing from the previous one stays on
 * screen. Without a company, pages that need one are replaced by the next step.
 */
function CompanyPage({ children }: { children: React.ReactNode }) {
  const { companyId } = useCompany();
  const page = activeWorkspacePage(usePathname());
  return (
    <div id="contenu" tabIndex={-1} key={companyId} className="min-w-0 flex-1 outline-none">
      {companyId || withoutCompany.has(page) ? children : (
        <WorkspacePage>
          <PageHeader title="Bienvenue" />
          <EmptyState icon={Building2} title="Votre compte n’est rattaché à aucune entreprise"
            action={<Button asChild><Link href={workspaceHref('settings')}>Créer le profil d’entreprise</Link></Button>}>
            Le profil sert à classer les avis selon vos domaines et vos pays d’intervention.
          </EmptyState>
        </WorkspacePage>
      )}
    </div>
  );
}

export function WorkspaceShell({ companies, initialCompanyId, userName, children }: {
  companies: CompanyOption[]; initialCompanyId: string; userName: string; children: React.ReactNode;
}) {
  return (
    <CompanyProvider companies={companies} initialCompanyId={initialCompanyId}>
      <a href="#contenu" className="sr-only z-50 rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Aller au contenu</a>
      <SidebarProvider>
        <WorkspaceSidebar userName={userName} />
        <div className="flex min-h-svh min-w-0 flex-1 flex-col bg-muted/50">
          <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-3 border-b bg-background px-3 sm:px-4">
            <SidebarTrigger aria-label="Afficher ou masquer le menu" />
            <div className="min-w-0 flex-1"><CompanySelect /></div>
            <LogoutButton />
          </header>
          <OfflineSyncIndicator />
          <CompanyPage>{children}</CompanyPage>
        </div>
      </SidebarProvider>
    </CompanyProvider>
  );
}
