import {
  Archive, Bell, BookOpen, Building2, Calculator, CalendarCheck2, CreditCard, FileText, FolderKanban, LayoutDashboard,
  ListChecks, PenLine, Radar, Users, type LucideIcon,
} from 'lucide-react';
import type { CompanyPermission } from './company-permissions';

// `permission` hides links the role cannot use. It is a convenience, not a control:
// every route checks the permission again on the server.
export type WorkspaceLink = { page: string; label: string; icon: LucideIcon; permission?: CompanyPermission };

const sections: { title: string; links: WorkspaceLink[] }[] = [
  { title: 'Pilotage', links: [
    { page: '', label: 'Vue d’ensemble', icon: LayoutDashboard },
    { page: 'opportunities', label: 'Opportunités', icon: Radar },
    { page: 'bids', label: 'Candidatures', icon: FolderKanban },
    { page: 'notifications', label: 'Notifications', icon: Bell },
  ] },
  { title: 'Préparation du dossier', links: [
    { page: 'compliance', label: 'Conformité du DAO', icon: ListChecks },
    { page: 'memoir', label: 'Mémoire technique', icon: PenLine },
    { page: 'financial', label: 'Offre financière', icon: Calculator, permission: 'finance:read' },
    { page: 'proposals', label: 'Dossier de candidature', icon: FileText },
    { page: 'library', label: 'Bibliothèque', icon: BookOpen },
  ] },
  { title: 'Entreprise', links: [
    { page: 'vault', label: 'Coffre administratif', icon: Archive, permission: 'vault:read' },
    { page: 'administration', label: 'Contrôle des pièces', icon: CalendarCheck2 },
    { page: 'team', label: 'Équipe', icon: Users },
    { page: 'billing', label: 'Abonnement', icon: CreditCard },
    { page: 'settings', label: 'Profil d’entreprise', icon: Building2 },
  ] },
];

const built = new Set((process.env.WORKSPACE_PAGES ?? '').split(','));
export const workspacePageExists = (page: string) => page === '' || built.has(page);
export const workspaceHref = (page: string) => page ? `/workspace/${page}` : '/workspace';
export const workspaceSections = sections
  .map(section => ({ ...section, links: section.links.filter(link => workspacePageExists(link.page)) }))
  .filter(section => section.links.length > 0);

/** The most specific link for a path, so /workspace/bids/42 keeps "Candidatures" active. */
export function activeWorkspacePage(pathname: string) {
  const page = pathname.replace(/^\/workspace\/?/, '').split('/')[0];
  return page;
}
