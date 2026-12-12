import { Panel } from '@/components/workspace-ui';
import { formatInstant } from '@/lib/labels';
import type { PanelProps } from './types';

const labels: Record<string, string> = {
  'bid.created': 'a créé la candidature',
  'bid.plan_updated': 'a modifié le pilotage',
  'bid.task_created': 'a ajouté une tâche',
  'bid.task_updated': 'a modifié une tâche',
  'bid.comment_added': 'a commenté',
  'bid.comment_removed': 'a retiré un commentaire',
  'bid.review_requested': 'a demandé la revue',
  'bid.approved': 'a approuvé la candidature',
  'bid.returned': 'a renvoyé la candidature en rédaction',
  'bid.reopened': 'a rouvert la candidature',
};

function reviewedVersion(detailsJson: string) {
  const { reviewedVersion: version } = JSON.parse(detailsJson) as { reviewedVersion?: number };
  return version ? ` (version ${version})` : '';
}

export function AuditPanel({ detail, nameOf }: PanelProps) {
  return (
    <Panel title="Historique">
      {detail.audit === null ? <p className="text-sm text-muted-foreground">L’historique est réservé aux propriétaires et aux approbateurs.</p> : (
        <ol className="max-h-96 space-y-3 overflow-y-auto text-sm" tabIndex={0} aria-label="Historique de la candidature">
          {detail.audit.map(event => (
            <li key={event.id}>
              <p><strong>{nameOf(event.actorId)}</strong> {labels[event.action] ?? event.action}{reviewedVersion(event.detailsJson)}</p>
              <p className="text-xs text-muted-foreground">{formatInstant(event.createdAt)}</p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
