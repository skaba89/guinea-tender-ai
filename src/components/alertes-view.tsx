'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Bell,
  Info,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Eye,
  EyeOff,
  ExternalLink,
} from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/lib/store'

const typeIcons: Record<string, { icon: React.ElementType; color: string }> = {
  info: { icon: Info, color: 'text-blue-500 bg-blue-50 dark:bg-blue-950' },
  warning: { icon: AlertTriangle, color: 'text-amber-500 bg-amber-50 dark:bg-amber-950' },
  success: { icon: CheckCircle, color: 'text-emerald-500 bg-emerald-50 dark:bg-emerald-950' },
  error: { icon: XCircle, color: 'text-red-500 bg-red-50 dark:bg-red-950' },
}

export function AlertesView() {
  const [filter, setFilter] = useState('all')
  const { setSelectedTenderId, setShowTenderDetail } = useAppStore()
  const queryClient = useQueryClient()

  const { data, isLoading } = useQuery({
    queryKey: ['alerts', filter],
    queryFn: async () => {
      const res = await fetch(`/api/alerts?filter=${filter}`)
      if (!res.ok) throw new Error('Failed to fetch')
      return res.json()
    },
  })

  const toggleReadMutation = useMutation({
    mutationFn: async ({ id, isRead }: { id: string; isRead: boolean }) => {
      const res = await fetch(`/api/alerts/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isRead }),
      })
      if (!res.ok) throw new Error('Failed to update')
      return res.json()
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['alerts'] })
      queryClient.invalidateQueries({ queryKey: ['alerts-count'] })
    },
  })

  const handleTenderClick = (tenderId: string | null) => {
    if (tenderId) {
      setSelectedTenderId(tenderId)
      setShowTenderDetail(true)
    }
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-emerald-600" />
          <h2 className="text-lg font-semibold">Centre de notifications</h2>
          {data?.unreadCount > 0 && (
            <Badge className="bg-emerald-600 text-white">{data.unreadCount} non lue(s)</Badge>
          )}
        </div>
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="w-full sm:w-44">
            <SelectValue placeholder="Filtrer" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Toutes</SelectItem>
            <SelectItem value="unread">Non lues</SelectItem>
            <SelectItem value="read">Lues</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map(i => (
            <Skeleton key={i} className="h-20 rounded-lg" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && data?.alerts?.length === 0 && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-muted mb-4">
            <Bell className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="text-lg font-semibold mb-1">Aucune alerte</h3>
          <p className="text-sm text-muted-foreground max-w-sm">
            {filter === 'unread'
              ? 'Vous n\'avez aucune alerte non lue'
              : filter === 'read'
              ? 'Vous n\'avez aucune alerte lue'
              : 'Aucune alerte pour le moment'}
          </p>
        </div>
      )}

      {/* Alert List */}
      {!isLoading && data?.alerts?.length > 0 && (
        <div className="space-y-2">
          {data.alerts.map((alert: {
            id: string
            title: string
            message: string
            type: string
            isRead: boolean
            createdAt: string
            tenderId: string | null
            tender: { id: string; title: string; reference: string } | null
          }) => {
            const typeConfig = typeIcons[alert.type] || typeIcons.info
            const TypeIcon = typeConfig.icon

            return (
              <Card
                key={alert.id}
                className={`transition-all hover:shadow-sm ${!alert.isRead ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/30 dark:bg-emerald-950/20' : ''}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    {/* Type icon */}
                    <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${typeConfig.color}`}>
                      <TypeIcon className="h-4 w-4" />
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {!alert.isRead && (
                            <div className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                          )}
                          <h4 className="text-sm font-semibold">{alert.title}</h4>
                        </div>
                        <span className="text-xs text-muted-foreground whitespace-nowrap">
                          {new Date(alert.createdAt).toLocaleDateString('fr-FR', {
                            day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1 leading-relaxed">
                        {alert.message}
                      </p>

                      {/* Actions */}
                      <div className="flex items-center gap-2 mt-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-xs"
                          onClick={() => toggleReadMutation.mutate({ id: alert.id, isRead: !alert.isRead })}
                        >
                          {alert.isRead ? (
                            <>
                              <EyeOff className="mr-1 h-3 w-3" />
                              Marquer non lu
                            </>
                          ) : (
                            <>
                              <Eye className="mr-1 h-3 w-3" />
                              Marquer comme lu
                            </>
                          )}
                        </Button>
                        {alert.tender && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs text-emerald-600 hover:text-emerald-700"
                            onClick={() => handleTenderClick(alert.tenderId)}
                          >
                            <ExternalLink className="mr-1 h-3 w-3" />
                            Voir l&apos;appel d&apos;offres
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
