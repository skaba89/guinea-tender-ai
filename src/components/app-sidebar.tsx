'use client'

import {
  LayoutDashboard,
  Eye,
  Brain,
  Bell,
  Star,
  Radar,
} from 'lucide-react'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import { useAppStore, type View } from '@/lib/store'
import { useQuery } from '@tanstack/react-query'

const navItems: { view: View; label: string; icon: React.ElementType }[] = [
  { view: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { view: 'veille', label: 'Veille', icon: Eye },
  { view: 'analyse', label: 'Analyse IA', icon: Brain },
  { view: 'alertes', label: 'Alertes', icon: Bell },
  { view: 'favoris', label: 'Favoris', icon: Star },
]

export function AppSidebar() {
  const { activeView, setActiveView } = useAppStore()

  const { data: alertsData } = useQuery({
    queryKey: ['alerts-count'],
    queryFn: async () => {
      const res = await fetch('/api/alerts?filter=unread')
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
    refetchInterval: 30000,
  })

  const unreadCount = alertsData?.unreadCount || 0

  return (
    <Sidebar>
      <SidebarHeader className="border-b border-border/50">
        <div className="flex items-center gap-2 px-2 py-1">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 text-white">
            <Radar className="h-4 w-4" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-bold tracking-tight">Tender360 Africa</span>
            <span className="text-[10px] text-violet-600 font-medium">Powered by DSIG</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Navigation</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {navItems.map((item) => (
                <SidebarMenuItem key={item.view}>
                  <SidebarMenuButton
                    isActive={activeView === item.view}
                    onClick={() => setActiveView(item.view)}
                    tooltip={item.label}
                    className={
                      activeView === item.view
                        ? 'bg-violet-50 text-violet-700 hover:bg-violet-100 hover:text-violet-800 dark:bg-violet-950 dark:text-violet-300 dark:hover:bg-violet-900 dark:hover:text-violet-200'
                        : ''
                    }
                  >
                    <item.icon className={activeView === item.view ? 'text-violet-600' : ''} />
                    <span>{item.label}</span>
                  </SidebarMenuButton>
                  {item.view === 'alertes' && unreadCount > 0 && (
                    <SidebarMenuBadge className="bg-violet-600 text-white">
                      {unreadCount}
                    </SidebarMenuBadge>
                  )}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-border/50">
        <div className="px-2 py-1">
          <p className="text-[10px] text-muted-foreground">Tender360 Africa</p>
          <p className="text-[10px] text-muted-foreground">DSIG Consulting · Afrique</p>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
