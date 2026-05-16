'use client'

import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/lib/store'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Search,
  Calendar,
  Building2,
  MapPin,
  Brain,
  Star,
  FileText,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { useState } from 'react'

const statusLabels: Record<string, string> = {
  open: 'Ouvert',
  closed: 'Clôturé',
  expiring_soon: 'Expire bientôt',
  awarded: 'Attribué',
  cancelled: 'Annulé',
}

const statusBadgeVariants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
  open: 'default',
  closed: 'secondary',
  expiring_soon: 'destructive',
  awarded: 'outline',
  cancelled: 'secondary',
}

export function VeilleView() {
  const {
    searchQuery, setSearchQuery,
    statusFilter, setStatusFilter,
    categoryFilter, setCategoryFilter,
    regionFilter, setRegionFilter,
    setSelectedTenderId, setShowTenderDetail,
  } = useAppStore()

  const [showFilters, setShowFilters] = useState(false)

  const { data: categories } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => {
      const res = await fetch('/api/categories')
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const { data: regions } = useQuery({
    queryKey: ['regions'],
    queryFn: async () => {
      const res = await fetch('/api/regions')
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const params = new URLSearchParams()
  if (searchQuery) params.set('search', searchQuery)
  if (statusFilter !== 'all') params.set('status', statusFilter)
  if (categoryFilter !== 'all') params.set('category', categoryFilter)
  if (regionFilter !== 'all') params.set('region', regionFilter)

  const { data, isLoading } = useQuery({
    queryKey: ['tenders', searchQuery, statusFilter, categoryFilter, regionFilter],
    queryFn: async () => {
      const res = await fetch(`/api/tenders?${params.toString()}`)
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const handleTenderClick = (tenderId: string) => {
    setSelectedTenderId(tenderId)
    setShowTenderDetail(true)
  }

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return null
    return new Date(date).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  const hasActiveFilters = statusFilter !== 'all' || categoryFilter !== 'all' || regionFilter !== 'all'

  const clearFilters = () => {
    setStatusFilter('all')
    setCategoryFilter('all')
    setRegionFilter('all')
    setSearchQuery('')
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Rechercher un appel d'offres..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
          {searchQuery && (
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-1 top-1/2 -translate-y-1/2 h-7 w-7"
              onClick={() => setSearchQuery('')}
            >
              <X className="h-3 w-3" />
            </Button>
          )}
        </div>
        <Button
          variant={showFilters ? 'default' : 'outline'}
          size="sm"
          onClick={() => setShowFilters(!showFilters)}
          className={showFilters ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
        >
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Filtres
          {hasActiveFilters && (
            <Badge variant="secondary" className="ml-2 h-5 w-5 p-0 flex items-center justify-center text-[10px]">
              !
            </Badge>
          )}
        </Button>
      </div>

      {/* Filters */}
      {showFilters && (
        <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-lg border bg-muted/30">
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Statut" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les statuts</SelectItem>
              <SelectItem value="open">Ouvert</SelectItem>
              <SelectItem value="expiring_soon">Expire bientôt</SelectItem>
              <SelectItem value="closed">Clôturé</SelectItem>
              <SelectItem value="awarded">Attribué</SelectItem>
              <SelectItem value="cancelled">Annulé</SelectItem>
            </SelectContent>
          </Select>

          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full sm:w-52">
              <SelectValue placeholder="Catégorie" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les catégories</SelectItem>
              {categories?.map((cat: { id: string; name: string }) => (
                <SelectItem key={cat.id} value={cat.id}>{cat.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={regionFilter} onValueChange={setRegionFilter}>
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="Région" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes les régions</SelectItem>
              {regions?.map((region: string) => (
                <SelectItem key={region} value={region}>{region}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="whitespace-nowrap">
              <X className="mr-1 h-3 w-3" />
              Effacer
            </Button>
          )}
        </div>
      )}

      {/* Results count */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {isLoading ? 'Chargement...' : `${data?.total || 0} appel(s) d'offres trouvé(s)`}
        </p>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map(i => (
            <Skeleton key={i} className="h-48 rounded-lg" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && data?.tenders?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted mb-4">
            <FileText className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold mb-1">Aucun résultat</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            Aucun appel d&apos;offres ne correspond à vos critères de recherche. Essayez de modifier vos filtres.
          </p>
          {hasActiveFilters && (
            <Button variant="outline" size="sm" onClick={clearFilters} className="mt-4">
              Effacer les filtres
            </Button>
          )}
        </div>
      )}

      {/* Tender Cards Grid */}
      {!isLoading && data?.tenders?.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {data.tenders.map((tender: {
            id: string
            title: string
            reference: string
            status: string
            organization: string | null
            region: string | null
            deadlineDate: string | null
            aiScore: number | null
            isFavorite: boolean
            category: { name: string; color: string } | null
          }) => (
            <Card
              key={tender.id}
              className="cursor-pointer hover:shadow-md hover:border-emerald-300 dark:hover:border-emerald-700 transition-all group"
              onClick={() => handleTenderClick(tender.id)}
            >
              <CardContent className="p-4 space-y-3">
                {/* Header */}
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold leading-tight line-clamp-2 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                    {tender.title}
                  </h3>
                  {tender.isFavorite && (
                    <Star className="h-4 w-4 text-amber-500 fill-amber-500 shrink-0" />
                  )}
                </div>

                {/* Reference */}
                <p className="text-xs text-muted-foreground">{tender.reference}</p>

                {/* Organization */}
                {tender.organization && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Building2 className="h-3 w-3 shrink-0" />
                    <span className="truncate">{tender.organization}</span>
                  </div>
                )}

                {/* Region */}
                {tender.region && (
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span>{tender.region}</span>
                  </div>
                )}

                {/* Badges row */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {tender.category && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0"
                      style={{ borderColor: tender.category.color, color: tender.category.color }}
                    >
                      {tender.category.name}
                    </Badge>
                  )}
                  <Badge variant={statusBadgeVariants[tender.status] || 'outline'} className="text-[10px] px-1.5 py-0">
                    {statusLabels[tender.status] || tender.status}
                  </Badge>
                </div>

                {/* Footer: deadline + AI score */}
                <div className="flex items-center justify-between pt-1 border-t">
                  {tender.deadlineDate && (
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Calendar className="h-3 w-3" />
                      <span>{formatDate(tender.deadlineDate)}</span>
                    </div>
                  )}
                  {tender.aiScore !== null && tender.aiScore !== undefined && (
                    <div className="flex items-center gap-1 text-xs">
                      <Brain className="h-3 w-3 text-emerald-600" />
                      <span className="font-medium text-emerald-600">{tender.aiScore <= 1 ? Math.round(tender.aiScore * 100) : Math.round(tender.aiScore)}%</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
