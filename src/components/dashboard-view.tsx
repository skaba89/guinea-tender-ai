'use client'

import { useQuery } from '@tanstack/react-query'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  FileText,
  FolderOpen,
  AlertTriangle,
  Star,
  TrendingUp,
} from 'lucide-react'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  LineChart,
  Line,
} from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { useAppStore } from '@/lib/store'

const statusColors: Record<string, string> = {
  open: '#10b981',
  closed: '#6b7280',
  awarded: '#3b82f6',
  cancelled: '#ef4444',
  expiring_soon: '#f59e0b',
}

const statusLabels: Record<string, string> = {
  open: 'Ouverts',
  closed: 'Clôturés',
  awarded: 'Attribués',
  cancelled: 'Annulés',
  expiring_soon: 'Expirent bientôt',
}

const barChartConfig: ChartConfig = {
  count: { label: 'Nombre' },
}

const pieChartConfig: ChartConfig = {
  count: { label: 'Nombre' },
  Ouverts: { label: 'Ouverts', color: '#10b981' },
  Clôturés: { label: 'Clôturés', color: '#6b7280' },
  Attribués: { label: 'Attribués', color: '#3b82f6' },
  Annulés: { label: 'Annulés', color: '#ef4444' },
}

const lineChartConfig: ChartConfig = {
  count: { label: 'Appels d\'offres', color: '#10b981' },
}

const tenderStatusBadgeVariants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  open: 'default',
  closed: 'secondary',
  expiring_soon: 'destructive',
  awarded: 'outline',
  cancelled: 'secondary',
}

const tenderStatusLabels: Record<string, string> = {
  open: 'Ouvert',
  closed: 'Clôturé',
  expiring_soon: 'Expire bientôt',
  awarded: 'Attribué',
  cancelled: 'Annulé',
}

export function DashboardView() {
  const { setActiveView, setSelectedTenderId, setShowTenderDetail } = useAppStore()

  const { data: stats, isLoading } = useQuery({
    queryKey: ['stats'],
    queryFn: async () => {
      const res = await fetch('/api/stats')
      if (!res.ok) throw new Error('Failed to fetch stats')
      return res.json()
    },
  })

  const { data: recentTenders } = useQuery({
    queryKey: ['recent-tenders'],
    queryFn: async () => {
      const res = await fetch('/api/tenders?limit=5')
      if (!res.ok) throw new Error('Failed to fetch tenders')
      return res.json()
    },
  })

  const handleTenderClick = (id: string) => {
    setSelectedTenderId(id)
    setShowTenderDetail(true)
  }

  const statCards = [
    {
      title: 'Total appels d\'offres',
      value: stats?.totalTenders || 0,
      icon: FileText,
      color: 'text-emerald-600',
      bgColor: 'bg-emerald-50 dark:bg-emerald-950',
      onClick: () => setActiveView('veille'),
    },
    {
      title: 'Ouverts',
      value: stats?.openTenders || 0,
      icon: FolderOpen,
      color: 'text-blue-600',
      bgColor: 'bg-blue-50 dark:bg-blue-950',
      onClick: () => setActiveView('veille'),
    },
    {
      title: 'Expirent bientôt',
      value: stats?.expiringTenders || 0,
      icon: AlertTriangle,
      color: 'text-red-600',
      bgColor: 'bg-red-50 dark:bg-red-950',
      onClick: () => setActiveView('veille'),
    },
    {
      title: 'Favoris',
      value: stats?.favoriteTenders || 0,
      icon: Star,
      color: 'text-amber-600',
      bgColor: 'bg-amber-50 dark:bg-amber-950',
      onClick: () => setActiveView('favoris'),
    },
  ]

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => (
            <Skeleton key={i} className="h-28 rounded-lg" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-72 rounded-lg" />
          <Skeleton className="h-72 rounded-lg" />
        </div>
        <Skeleton className="h-64 rounded-lg" />
      </div>
    )
  }

  // Transform statusStats for pie chart
  const pieData = (stats?.statusStats || []).map((item: { status: string; count: number }) => ({
    status: statusLabels[item.status] || item.status,
    count: item.count,
  }))

  // Transform categoryStats for bar chart
  const barData = (stats?.categoryStats || []).map((item: { name: string; count: number }) => ({
    category: item.name,
    count: item.count,
  }))

  return (
    <div className="space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card) => (
          <Card
            key={card.title}
            className="cursor-pointer hover:shadow-md transition-shadow"
            onClick={card.onClick}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{card.title}</p>
                  <p className="text-2xl font-bold mt-1">{card.value}</p>
                </div>
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${card.bgColor}`}>
                  <card.icon className={`h-5 w-5 ${card.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Bar Chart - By Category */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Appels d&apos;offres par catégorie</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={barChartConfig} className="h-56 w-full">
              <BarChart data={barData} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" />
                <YAxis dataKey="category" type="category" width={130} tick={{ fontSize: 11 }} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="count" fill="#10b981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        {/* Pie Chart - By Status */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Répartition par statut</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={pieChartConfig} className="h-56 w-full">
              <PieChart>
                <ChartTooltip content={<ChartTooltipContent />} />
                <Pie
                  data={pieData}
                  dataKey="count"
                  nameKey="status"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label={({ status, count }) => `${status}: ${count}`}
                >
                  {(stats?.statusStats || []).map((entry: { status: string }, index: number) => (
                    <Cell key={`cell-${index}`} fill={statusColors[entry.status] || '#6b7280'} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* Line Chart - Monthly Evolution */}
      {(stats?.monthlyStats?.length || 0) > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-semibold">Évolution mensuelle</CardTitle>
          </CardHeader>
          <CardContent>
            <ChartContainer config={lineChartConfig} className="h-56 w-full">
              <LineChart data={stats?.monthlyStats || []}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Line type="monotone" dataKey="count" stroke="#10b981" strokeWidth={2} dot={{ fill: '#10b981' }} />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      )}

      {/* Recent Tenders */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-emerald-600" />
            Appels d&apos;offres récents
          </CardTitle>
          <CardDescription className="text-xs">Les 5 derniers appels d&apos;offres ajoutés</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {(recentTenders?.tenders || []).map((tender: {
              id: string
              title: string
              reference: string
              status: string
              organization: string | null
              deadlineDate: string | null
              category: { name: string; color: string } | null
            }) => (
              <div
                key={tender.id}
                className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
                onClick={() => handleTenderClick(tender.id)}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{tender.title}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-muted-foreground">{tender.reference}</span>
                    {tender.organization && (
                      <span className="text-xs text-muted-foreground hidden sm:inline">• {tender.organization}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 ml-2">
                  {tender.category && (
                    <Badge
                      variant="outline"
                      className="text-[10px] hidden sm:inline-flex"
                      style={{ borderColor: tender.category.color, color: tender.category.color }}
                    >
                      {tender.category.name}
                    </Badge>
                  )}
                  <Badge variant={tenderStatusBadgeVariants[tender.status] || 'outline'} className="text-[10px]">
                    {tenderStatusLabels[tender.status] || tender.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
