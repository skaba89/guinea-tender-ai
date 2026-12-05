'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Brain,
  Sparkles,
  TrendingUp,
  Tag,
  FileText,
  History,
  Loader2,
  CheckCircle,
  AlertCircle,
  Zap,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

interface AnalysisResult {
  score: number
  summary: string
  keywords: string[]
  recommendation: string
  strengths?: string[]
  risks?: string[]
  budgetAnalysis?: string
}

const recommendationConfig: Record<string, { label: string; color: string; icon: React.ElementType }> = {
  'SOUMETTRE': { label: 'Fortement recommandé', color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950', icon: CheckCircle },
  'Recommandé': { label: 'Recommandé', color: 'text-amber-600 bg-amber-50 dark:bg-amber-950', icon: AlertCircle },
  'NE PAS SOUMETTRE': { label: 'Non recommandé', color: 'text-red-600 bg-red-50 dark:bg-red-950', icon: AlertCircle },
  'À ÉVALUER': { label: 'À évaluer', color: 'text-orange-600 bg-orange-50 dark:bg-orange-950', icon: Zap },
}

function getRecommendationConfig(recommendation: string) {
  const lower = recommendation.toLowerCase()
  if (lower.includes('soumettre') && !lower.includes('ne pas')) {
    return recommendationConfig['SOUMETTRE']
  }
  if (lower.includes('ne pas')) {
    return recommendationConfig['NE PAS SOUMETTRE']
  }
  if (lower.includes('évaluer')) {
    return recommendationConfig['À ÉVALUER']
  }
  return recommendationConfig['Recommandé']
}

function ScoreGauge({ score }: { score: number }) {
  const percentage = Math.round(score)
  const circumference = 2 * Math.PI * 45
  const strokeDashoffset = circumference - (percentage / 100) * circumference
  const color = percentage >= 85 ? '#10b981' : percentage >= 70 ? '#f59e0b' : '#ef4444'

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="relative h-32 w-32">
        <svg className="h-32 w-32 -rotate-90" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="45" fill="none" stroke="currentColor" className="text-muted/30" strokeWidth="8" />
          <circle
            cx="50" cy="50" r="45" fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeDashoffset}
            className="transition-all duration-1000 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <span className="text-2xl font-bold" style={{ color }}>{percentage}%</span>
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Score de pertinence IA</p>
    </div>
  )
}

export function AnalyseView() {
  const [analysisMode, setAnalysisMode] = useState<'tender' | 'text'>('tender')
  const [selectedTenderId, setSelectedTenderId] = useState<string>('')
  const [customText, setCustomText] = useState('')
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null)
  const queryClient = useQueryClient()

  const { data: tenders } = useQuery({
    queryKey: ['tenders-list'],
    queryFn: async () => {
      const res = await fetch('/api/tenders?limit=50')
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const { data: analyses, isLoading: analysesLoading } = useQuery({
    queryKey: ['analyses'],
    queryFn: async () => {
      const res = await fetch('/api/analyses')
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const analyzeMutation = useMutation({
    mutationFn: async () => {
      const body: { tenderId?: string; text?: string } = {}

      if (analysisMode === 'tender') {
        if (!selectedTenderId) throw new Error('Aucun appel d\'offres sélectionné')
        body.tenderId = selectedTenderId
      } else {
        if (!customText.trim()) throw new Error('Veuillez entrer un texte à analyser')
        body.text = customText
      }

      const res = await fetch('/api/analyse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Erreur inconnue' }))
        throw new Error(err.error || 'Erreur lors de l\'analyse')
      }

      const data = await res.json()
      return data.analysis as AnalysisResult
    },
    onSuccess: (data) => {
      // Normalize score to 0-100 range
      const normalizedData = { ...data }
      if (data.score && data.score <= 1) {
        normalizedData.score = Math.round(data.score * 100)
      }
      setAnalysisResult(normalizedData)
      queryClient.invalidateQueries({ queryKey: ['analyses'] })
      queryClient.invalidateQueries({ queryKey: ['tenders'] })
      queryClient.invalidateQueries({ queryKey: ['stats'] })
      toast.success('Analyse IA terminée avec succès')
    },
    onError: (error: Error) => {
      toast.error(error.message || 'Erreur lors de l\'analyse')
    },
  })

  return (
    <div className="space-y-6">
      {/* Analysis Input */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Brain className="h-5 w-5 text-emerald-600" />
            Analyse IA
          </CardTitle>
          <CardDescription className="text-xs">
            Sélectionnez un appel d&apos;offres ou collez du texte pour lancer une analyse IA avec GLM-4
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Mode selection */}
          <div className="flex gap-2">
            <Button
              variant={analysisMode === 'tender' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setAnalysisMode('tender')}
              className={analysisMode === 'tender' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
            >
              <FileText className="mr-2 h-4 w-4" />
              Appel d&apos;offres
            </Button>
            <Button
              variant={analysisMode === 'text' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setAnalysisMode('text')}
              className={analysisMode === 'text' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
            >
              <Sparkles className="mr-2 h-4 w-4" />
              Texte personnalisé
            </Button>
          </div>

          {/* Tender selection */}
          {analysisMode === 'tender' && (
            <Select value={selectedTenderId} onValueChange={setSelectedTenderId}>
              <SelectTrigger>
                <SelectValue placeholder="Sélectionner un appel d'offres..." />
              </SelectTrigger>
              <SelectContent>
                {tenders?.tenders?.map((tender: { id: string; title: string; reference: string }) => (
                  <SelectItem key={tender.id} value={tender.id}>
                    <span className="truncate">{tender.reference} - {tender.title}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Custom text input */}
          {analysisMode === 'text' && (
            <Textarea
              placeholder="Collez ici le texte de l'appel d'offres à analyser..."
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              rows={6}
            />
          )}

          {/* Analyze button */}
          <Button
            onClick={() => analyzeMutation.mutate()}
            disabled={analyzeMutation.isPending || (analysisMode === 'tender' && !selectedTenderId) || (analysisMode === 'text' && !customText.trim())}
            className="bg-emerald-600 hover:bg-emerald-700 w-full sm:w-auto"
          >
            {analyzeMutation.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Analyse IA en cours...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                Lancer l&apos;analyse IA
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Analysis Result */}
      {(analyzeMutation.isPending || analysisResult) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-emerald-600" />
              Résultats de l&apos;analyse
            </CardTitle>
          </CardHeader>
          <CardContent>
            {analyzeMutation.isPending ? (
              <div className="space-y-4">
                <div className="flex justify-center">
                  <Skeleton className="h-32 w-32 rounded-full" />
                </div>
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-1/2" />
                <div className="flex gap-2">
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-6 w-20" />
                  <Skeleton className="h-6 w-20" />
                </div>
              </div>
            ) : analysisResult ? (
              <div className="space-y-6">
                {/* Score Gauge */}
                <ScoreGauge score={analysisResult.score} />

                {/* Recommendation */}
                <div className="flex justify-center">
                  <div className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium ${getRecommendationConfig(analysisResult.recommendation).color}`}>
                    {(() => {
                      const Icon = getRecommendationConfig(analysisResult.recommendation).icon
                      return <Icon className="h-4 w-4" />
                    })()}
                    {analysisResult.recommendation}
                  </div>
                </div>

                {/* Summary */}
                <div>
                  <h4 className="text-sm font-semibold mb-2">Résumé</h4>
                  <p className="text-sm text-muted-foreground leading-relaxed">{analysisResult.summary}</p>
                </div>

                {/* Strengths */}
                {analysisResult.strengths && analysisResult.strengths.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2 text-emerald-600 flex items-center gap-2">
                      <CheckCircle className="h-4 w-4" />
                      Points forts
                    </h4>
                    <ul className="space-y-1">
                      {analysisResult.strengths.map((s, i) => (
                        <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                          <span className="text-emerald-500 mt-1">+</span>
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Risks */}
                {analysisResult.risks && analysisResult.risks.length > 0 && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2 text-amber-600 flex items-center gap-2">
                      <AlertCircle className="h-4 w-4" />
                      Risques identifiés
                    </h4>
                    <ul className="space-y-1">
                      {analysisResult.risks.map((r, i) => (
                        <li key={i} className="text-sm text-muted-foreground flex items-start gap-2">
                          <span className="text-amber-500 mt-1">!</span>
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Budget Analysis */}
                {analysisResult.budgetAnalysis && (
                  <div>
                    <h4 className="text-sm font-semibold mb-2">Analyse budgétaire</h4>
                    <p className="text-sm text-muted-foreground leading-relaxed">{analysisResult.budgetAnalysis}</p>
                  </div>
                )}

                {/* Keywords */}
                <div>
                  <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                    <Tag className="h-4 w-4 text-emerald-600" />
                    Mots-clés
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {analysisResult.keywords.map((keyword, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">
                        {keyword}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Analysis History */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <History className="h-5 w-5 text-emerald-600" />
            Historique des analyses
          </CardTitle>
        </CardHeader>
        <CardContent>
          {analysesLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => (
                <Skeleton key={i} className="h-16 rounded-lg" />
              ))}
            </div>
          ) : analyses?.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Aucune analyse précédente. Lancez votre première analyse ci-dessus.
            </p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {analyses?.map((analysis: {
                id: string
                type: string
                input: string
                output: string
                createdAt: string
                duration: number | null
              }) => {
                let result: AnalysisResult | null = null
                try {
                  result = JSON.parse(analysis.output)
                  // Normalize score
                  if (result && result.score && result.score <= 1) {
                    result.score = Math.round(result.score * 100)
                  }
                } catch { /* ignore */ }

                return (
                  <div
                    key={analysis.id}
                    className="flex items-center justify-between p-3 rounded-lg border hover:bg-muted/50 cursor-pointer transition-colors"
                    onClick={() => result && setAnalysisResult(result)}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{analysis.input.substring(0, 80)}...</p>
                      <div className="flex items-center gap-2 mt-1">
                        <Badge variant="outline" className="text-[10px]">
                          {analysis.type === 'tender_analysis' ? 'Appel d\'offres' : 'Texte'}
                        </Badge>
                        <span className="text-xs text-muted-foreground">
                          {new Date(analysis.createdAt).toLocaleDateString('fr-FR', {
                            day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
                          })}
                        </span>
                        {analysis.duration && (
                          <span className="text-xs text-muted-foreground">
                            {analysis.duration}ms
                          </span>
                        )}
                      </div>
                    </div>
                    {result && (
                      <div className="ml-2 flex items-center gap-1">
                        <Brain className="h-3 w-3 text-emerald-600" />
                        <span className="text-sm font-bold text-emerald-600">{Math.round(result.score)}%</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
