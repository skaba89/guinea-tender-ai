import Link from 'next/link';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui/button';

// Only describes what the application does today. Add a claim here once it works.
const steps = [
  { title: 'Repérer', text: 'Les avis collectés auprès de sources publiques sont classés selon vos domaines d’activité et vos pays d’intervention. Les dates limites proches sont signalées.' },
  { title: 'Vérifier', text: 'Les exigences du dossier d’appel d’offres sont présentées avec la page et la citation d’origine. Une personne de votre équipe les contrôle.' },
  { title: 'Chiffrer', text: 'Quantités, prix, coûts et taxes sont calculés en francs guinéens, avec les taux que vous renseignez.' },
  { title: 'Assembler', text: 'Les brouillons Word et Excel sont réunis dans une archive, à relire avant tout dépôt.' },
];
const guarantees = [
  { title: 'Double authentification', text: 'Chaque connexion demande un mot de passe et un code à usage unique.' },
  { title: 'Données séparées', text: 'Une entreprise ne voit que ses propres candidatures et documents.' },
  { title: 'Validation par un tiers', text: 'L’auteur d’une candidature ne peut pas l’approuver lui-même.' },
];

export default function Home() {
  return (
    <div className="min-h-svh">
      <header className="bg-dsig-night text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <Brand />
          <Button asChild variant="outline" className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white focus-visible:ring-sidebar-ring"><Link href="/login">Se connecter</Link></Button>
        </div>
      </header>
      <main>
        <section className="bg-dsig-night text-white">
          <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-8 sm:pt-20">
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-5xl">Préparez vos réponses aux appels d’offres au même endroit.</h1>
            <p className="mt-5 max-w-2xl text-lg text-sidebar-foreground">Tender360 Africa aide les entreprises en Guinée à repérer les avis qui les concernent, à vérifier les exigences et à constituer leur dossier.</p>
            <Button asChild size="lg" className="mt-8 bg-white text-dsig-night hover:bg-white/90 focus-visible:ring-sidebar-ring"><Link href="/login">Accéder à mon espace</Link></Button>
            <figure className="mt-12">
              <img src="/workspace-preview.webp" width={1440} height={760} alt="Espace entreprise : chiffres clés, liste des actions à traiter et avis classés par priorité." className="w-full rounded-t-lg border border-b-0 border-white/20" />
              <figcaption className="-mx-4 border-b bg-muted px-4 py-2 text-center text-sm text-muted-foreground sm:-mx-8">Capture de l’application avec des données fictives.</figcaption>
            </figure>
          </div>
        </section>
        <section aria-labelledby="steps" className="mx-auto max-w-6xl px-4 py-14 sm:px-8 sm:py-20">
          <h2 id="steps" className="text-3xl font-semibold tracking-tight">De l’avis au dossier</h2>
          <ol className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {steps.map((step, index) => (
              <li key={step.title} className="border-t-2 border-primary pt-4">
                <h3 className="text-lg font-semibold">{index + 1}. {step.title}</h3>
                <p className="mt-2 text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="protection" className="border-y bg-muted">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
            <h2 id="protection" className="text-3xl font-semibold tracking-tight">Protection de vos dossiers</h2>
            <dl className="mt-8 grid gap-8 md:grid-cols-3">
              {guarantees.map(item => <div key={item.title}><dt className="font-semibold">{item.title}</dt><dd className="mt-2 text-muted-foreground">{item.text}</dd></div>)}
            </dl>
          </div>
        </section>
        <section aria-labelledby="limits" className="mx-auto max-w-6xl px-4 py-14 sm:px-8">
          <h2 id="limits" className="text-3xl font-semibold tracking-tight">Ce qui reste entre vos mains</h2>
          <p className="mt-4 max-w-3xl text-muted-foreground">Tender360 Africa ne dépose pas d’offre à votre place et ne garantit ni votre éligibilité ni l’attribution d’un marché. Vérifiez toujours l’avis officiel avant de répondre.</p>
        </section>
      </main>
      <footer className="bg-dsig-night px-4 py-8 text-sm text-sidebar-foreground sm:px-8">
        <p className="mx-auto max-w-6xl">Tender360 Africa, un produit de DSIG Consulting. Les comptes sont ouverts par DSIG Consulting.</p>
      </footer>
    </div>
  );
}
