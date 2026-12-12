import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { PageHeader, WorkspacePage } from '@/components/workspace-ui';

export default function NotFound() {
  return (
    <WorkspacePage>
      <PageHeader title="Page introuvable" description="L’adresse est incorrecte ou la page a été déplacée." />
      <Button asChild><Link href="/">Retour à l’accueil</Link></Button>
    </WorkspacePage>
  );
}
