'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAppStore } from '@/lib/store'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Star,
  Calendar,
  Building2,
  MapPin,
  Brain,
  FileText,
  Heart,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'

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

export function FavorisView() {
  const { setSelectedTenderId, setShowTenderDetail } = useAppStore()
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['favorites'],
    queryFn: async () => {
      const res = await fetch('/api/tenders?favorites=true&limit=50')
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const removeFavoriteMutation = useMutation({
    mutationFn: async (tenderId: string) => {
      const res = await fetch(`/api/tenders/${tenderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isFavorite: false }),
      })
      if (!res.ok) throw new Error('Failed to update')
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['favorites'] })
      queryClient.invalidateQueries({ queryKey: ['tenders'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
      toast.success('Retiré des favoris')
    },
  })

  const handleTenderClick = (tenderId: string) => {
    setSelectedTenderId(tenderId)
    setShowTenderDetail(true)
  }

  const handleRemoveFavorite = (e: React.MouseEvent, tenderId: string) => {
    e.stopPropagation()
    removeFavoriteMutation.mutate(tenderId)
  }

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return null
    return new Date(date).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Heart className="h-5 w-5 text-emerald-600" />
        <h2 className="text-lg font-semibold">Mes favoris</h2>
        {data?.total > 0 && (
          <Badge variant="secondary" className="text-xs">{data.total}</Badge>
        )}
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map(i => (
            <Skeleton key={i} className="h-48 rounded-lg" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && data?.tenders?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted mb-4">
            <Star className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold mb-1">Aucun favori</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            Vous n&apos;avez pas encore ajouté d&apos;appels d&apos;offres à vos favoris. Cliquez sur l&apos;icône étoile pour en ajouter.
          </p>
        </div>
      )}

      {/* Favorite Tenders Grid */}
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
            category: { name: string; color: string } | null
          }) => (
            <Card
              key={tender.id}
              className="cursor-pointer hover:shadow-md hover:border-emerald-300 dark:hover:border-emerald-700 transition-all group relative"
              onClick={() => handleTenderClick(tender.id)}
            >
              <CardContent className="p-4 space-y-3">
                {/* Remove button */}
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2 h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-red-500"
                  onClick={(e) => handleRemoveFavorite(e, tender.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>

                {/* Header */}
                <div className="flex items-start gap-2 pr-6">
                  <Star className="h-4 w-4 text-amber-500 fill-amber-500 shrink-0 mt-0.5" />
                  <h3 className="text-sm font-semibold leading-tight line-clamp-2 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                    {tender.title}
                  </h3>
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
