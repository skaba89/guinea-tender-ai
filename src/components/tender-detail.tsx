'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAppStore } from '@/lib/store'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Star,
  Brain,
  CheckCircle,
  Calendar,
  Building2,
  MapPin,
  DollarSign,
  FileText,
  Phone,
  TrendingUp,
  Tag,
  AlertTriangle,
  X,
} from 'lucide-react'
import { toast } from 'sonner'

function ScoreGauge({ score }: { score: number | null }) {
  if (score === null || score === undefined) return null
  // Normalize: if score is 0-1, convert to 0-100
  const percentage = score <= 1 ? Math.round(score * 100) : Math.round(score)
  const color =
    percentage >= 85 ? 'text-emerald-600' :
    percentage >= 70 ? 'text-amber-500' :
    'text-red-500'
  const bgColor =
    percentage >= 85 ? 'bg-emerald-100 dark:bg-emerald-950' :
    percentage >= 70 ? 'bg-amber-100 dark:bg-amber-950' :
    'bg-red-100 dark:bg-red-950'

  return (
    <div className={`flex items-center gap-3 rounded-lg p-3 ${bgColor}`}>
      <div className={`text-3xl font-bold ${color}`}>{percentage}%</div>
      <div className="text-sm">
        <p className="font-medium">Score IA</p>
        <p className="text-muted-foreground text-xs">
          {percentage >= 85 ? 'Fortement recommandé' :
           percentage >= 70 ? 'Recommandé' :
           'À considérer'}
        </p>
      </div>
      <TrendingUp className={`ml-auto h-5 w-5 ${color}`} />
    </div>
  )
}

const statusLabels: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }> = {
  open: { label: 'Ouvert', variant: 'default' },
  closed: { label: 'Clôturé', variant: 'secondary' },
  expiring_soon: { label: 'Expire bientôt', variant: 'destructive' },
  awarded: { label: 'Attribué', variant: 'outline' },
  cancelled: { label: 'Annulé', variant: 'secondary' },
}

const recommendationLabels: Record<string, { label: string; color: string }> = {
  fortement_recommandé: { label: 'Fortement recommandé', color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950' },
  recommandé: { label: 'Recommandé', color: 'text-amber-600 bg-amber-50 dark:bg-amber-950' },
  à_considérer: { label: 'À considérer', color: 'text-orange-600 bg-orange-50 dark:bg-orange-950' },
}

export function TenderDetail() {
  const { selectedTenderId, showTenderDetail, setShowTenderDetail, setSelectedTenderId, setActiveView } = useAppStore()
  const queryClient = useQueryClient()

  const { data: tender, isLoading } = useQuery({
    queryKey: ['tender', selectedTenderId],
    queryFn: async () => {
      if (!selectedTenderId) return null
      const res = await fetch(`/api/tenders/${selectedTenderId}`)
      if (!res.ok) throw new Error('Failed to fetch tender')
      return res.json()
    },
    enabled: !!selectedTenderId && showTenderDetail,
  })

  const toggleFavoriteMutation = useMutation({
    mutationFn: async () => {
      if (!tender) return
      const res = await fetch(`/api/tenders/${tender.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isFavorite: !tender.isFavorite }),
      })
      if (!res.ok) throw new Error('Failed to update')
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tender', selectedTenderId] })
      queryClient.invalidateQueries({ queryKey: ['tenders'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
      toast.success(tender?.isFavorite ? 'Retiré des favoris' : 'Ajouté aux favoris')
    },
  })

  const markAsReadMutation = useMutation({
    mutationFn: async () => {
      if (!tender) return
      const res = await fetch(`/api/tenders/${tender.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead: true }),
      })
      if (!res.ok) throw new Error('Failed to update')
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tender', selectedTenderId] })
      queryClient.invalidateQueries({ queryKey: ['tenders'] })
      toast.success('Marqué comme lu')
    },
  })

  const handleClose = () => {
    setShowTenderDetail(false)
    setSelectedTenderId(null)
  }

  const handleAnalyze = () => {
    handleClose()
    setActiveView('analyse')
  }

  const formatDate = (date: string | Date | null | undefined) => {
    if (!date) return 'N/A'
    return new Date(date).toLocaleDateString('fr-FR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  }

  const formatBudget = (budget: string | null | undefined, currency: string = 'GNF') => {
    if (!budget) return 'N/A'
    const num = parseInt(budget)
    return new Intl.NumberFormat('fr-FR').format(num) + ' ' + currency
  }

  return (
    <Sheet open={showTenderDetail} onOpenChange={(open) => { if (!open) handleClose() }}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg md:max-w-xl lg:max-w-2xl overflow-y-auto p-0"
      >
        <SheetHeader className="sticky top-0 z-10 bg-background border-b px-6 py-4">
          <SheetTitle className="text-left text-base pr-6">
            {isLoading ? (
              <Skeleton className="h-6 w-3/4" />
            ) : (
              tender?.title || 'Détail de l\'appel d\'offres'
            )}
          </SheetTitle>
          <SheetDescription className="text-left text-xs">
            {tender?.reference && `Réf: ${tender.reference}`}
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="p-6 space-y-4">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : tender ? (
          <div className="p-6 space-y-6">
            {/* Status and Category */}
            <div className="flex flex-wrap items-center gap-2">
              {tender.status && (
                <Badge variant={statusLabels[tender.status]?.variant || 'outline'}>
                  {statusLabels[tender.status]?.label || tender.status}
                </Badge>
              )}
              {tender.category && (
                <Badge
                  variant="outline"
                  style={{ borderColor: tender.category.color, color: tender.category.color }}
                >
                  {tender.category.name}
                </Badge>
              )}
              {tender.isRead && (
                <Badge variant="secondary" className="text-xs">
                  <CheckCircle className="mr-1 h-3 w-3" />
                  Lu
                </Badge>
              )}
            </div>

            {/* AI Score */}
            {tender.aiScore !== null && tender.aiScore !== undefined && (
              <ScoreGauge score={tender.aiScore} />
            )}

            {/* Description */}
            <div>
              <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <FileText className="h-4 w-4 text-emerald-600" />
                Description
              </h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {tender.description || 'Aucune description disponible'}
              </p>
            </div>

            <Separator />

            {/* Details Grid */}
            <div className="grid gap-4">
              {tender.organization && (
                <div className="flex items-start gap-3">
                  <Building2 className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-xs text-muted-foreground">Organisation</p>
                    <p className="text-sm font-medium">{tender.organization}</p>
                  </div>
                </div>
              )}
              {tender.region && (
                <div className="flex items-start gap-3">
                  <MapPin className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-xs text-muted-foreground">Région</p>
                    <p className="text-sm font-medium">{tender.region}</p>
                  </div>
                </div>
              )}
              {tender.budget && (
                <div className="flex items-start gap-3">
                  <DollarSign className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-xs text-muted-foreground">Budget</p>
                    <p className="text-sm font-medium">{formatBudget(tender.budget, tender.currency)}</p>
                  </div>
                </div>
              )}
              {tender.publicationDate && (
                <div className="flex items-start gap-3">
                  <Calendar className="h-4 w-4 text-muted-foreground mt-0.5" />
                  <div>
                    <p className="text-xs text-muted-foreground">Date de publication</p>
                    <p className="text-sm font-medium">{formatDate(tender.publicationDate)}</p>
                  </div>
                </div>
              )}
              {tender.deadlineDate && (
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5" />
                  <div>
                    <p className="text-xs text-muted-foreground">Date limite</p>
                    <p className="text-sm font-medium text-red-600">{formatDate(tender.deadlineDate)}</p>
                  </div>
                </div>
              )}
            </div>

            <Separator />

            {/* Requirements */}
            {tender.requirements && (
              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  Exigences
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {tender.requirements}
                </p>
              </div>
            )}

            {/* Contact */}
            {tender.contactInfo && (
              <div>
                <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <Phone className="h-4 w-4 text-emerald-600" />
                  Contact
                </h3>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  {tender.contactInfo}
                </p>
              </div>
            )}

            <Separator />

            {/* AI Analysis Section */}
            {(tender.aiScore !== null || tender.aiSummary || tender.aiKeywords || tender.aiRecommendation) && (
              <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
                <h3 className="text-sm font-semibold flex items-center gap-2">
                  <Brain className="h-4 w-4 text-emerald-600" />
                  Analyse IA
                </h3>

                {tender.aiRecommendation && (
                  <div>
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${recommendationLabels[tender.aiRecommendation]?.color || 'bg-muted'}`}>
                      {recommendationLabels[tender.aiRecommendation]?.label || tender.aiRecommendation}
                    </span>
                  </div>
                )}

                {tender.aiSummary && (
                  <p className="text-sm text-muted-foreground">{tender.aiSummary}</p>
                )}

                {tender.aiKeywords && (
                  <div className="flex items-center gap-2 flex-wrap">
                    <Tag className="h-3 w-3 text-muted-foreground" />
                    {tender.aiKeywords.split(', ').map((keyword: string, i: number) => (
                      <Badge key={i} variant="secondary" className="text-[10px]">
                        {keyword}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={tender.isFavorite ? 'default' : 'outline'}
                  onClick={() => toggleFavoriteMutation.mutate()}
                  disabled={toggleFavoriteMutation.isPending}
                  className={tender.isFavorite ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
                >
                  <Star className={`mr-2 h-4 w-4 ${tender.isFavorite ? 'fill-current' : ''}`} />
                  {tender.isFavorite ? 'En favori' : 'Favori'}
                </Button>
                <Button
                  variant="outline"
                  onClick={handleAnalyze}
                >
                  <Brain className="mr-2 h-4 w-4" />
                  Analyser
                </Button>
              </div>
              {!tender.isRead && (
                <Button
                  variant="ghost"
                  onClick={() => markAsReadMutation.mutate()}
                  disabled={markAsReadMutation.isPending}
                  className="w-full"
                >
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Marquer comme lu
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="p-6 text-center text-muted-foreground">
            <p>Aucune donnée disponible</p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
