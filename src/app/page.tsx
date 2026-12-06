'use client'

import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/app-sidebar'
import { Tender360Welcome } from '@/components/tender360-welcome'
import { DashboardView } from '@/components/dashboard-view'
import { VeilleView } from '@/components/veille-view'
import { AnalyseView } from '@/components/analyse-view'
import { AlertesView } from '@/components/alertes-view'
import { FavorisView } from '@/components/favoris-view'
import { TenderDetail } from '@/components/tender-detail'
import { useAppStore } from '@/lib/store'
import { Separator } from '@/components/ui/separator'
import {
  LayoutDashboard,
  Eye,
  Brain,
  Bell,
  Star,
} from 'lucide-react'

const viewConfig: Record<string, { title: string; icon: React.ElementType }> = {
  dashboard: { title: 'Tableau de bord', icon: LayoutDashboard },
  veille: { title: 'Veille', icon: Eye },
  analyse: { title: 'Analyse IA', icon: Brain },
  alertes: { title: 'Alertes', icon: Bell },
  favoris: { title: 'Favoris', icon: Star },
}

export default function Home() {
  const { activeView } = useAppStore()
  const config = viewConfig[activeView]

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        {/* Header */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-2 h-4" />
          <div className="flex items-center gap-2">
            <config.icon className="h-4 w-4 text-violet-600" />
            <h1 className="text-sm font-semibold">{config.title}</h1>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 md:p-6 overflow-auto">
          {activeView === 'dashboard' && <div className="space-y-6"><Tender360Welcome /><DashboardView /></div>}
          {activeView === 'veille' && <VeilleView />}
          {activeView === 'analyse' && <AnalyseView />}
          {activeView === 'alertes' && <AlertesView />}
          {activeView === 'favoris' && <FavorisView />}
        </main>
      </SidebarInset>

      {/* Tender Detail Sheet - Always mounted */}
      <TenderDetail />
    </SidebarProvider>
  )
}
