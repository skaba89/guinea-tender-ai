'use client';
import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useCompany } from '@/components/company-context';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ErrorState, LoadingState, PageHeader, Panel, WorkspacePage } from '@/components/workspace-ui';
import { africanCountries, countryName } from '@/lib/african-countries';
import { companyProfileSchema, type CompanyProfile } from '@/lib/company-profile';
import { ApiError, fetchJson } from '@/lib/fetch-json';

const emptyProfile: CompanyProfile = { legalName: '', country: 'GN', sectors: [], skills: [], operatingCountries: ['GN'], references: [] };
const lines = (value: string) => [...new Set(value.split('\n').map(line => line.trim()).filter(Boolean))];

function ProfileFields({ profile, readOnly, submitLabel, onSave }: {
  profile: CompanyProfile; readOnly: boolean; submitLabel: string; onSave: (profile: CompanyProfile) => Promise<void>;
}) {
  const [legalName, setLegalName] = useState(profile.legalName), [country, setCountry] = useState(profile.country);
  const [sectors, setSectors] = useState(profile.sectors.join('\n')), [skills, setSkills] = useState(profile.skills.join('\n'));
  const [operating, setOperating] = useState(new Set(profile.operatingCountries));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  // A country saved earlier and absent from the list stays visible and is not lost.
  const extra = profile.operatingCountries.filter(code => !africanCountries.some(item => item.code === code)).map(code => ({ code, name: countryName(code) }));
  const homeCountries = africanCountries.some(item => item.code === profile.country) ? africanCountries : [...africanCountries, { code: profile.country, name: countryName(profile.country) }];

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    const parsed = companyProfileSchema.safeParse({ ...profile, legalName, country, sectors: lines(sectors), skills: lines(skills), operatingCountries: [...operating] });
    if (!parsed.success) {
      const field = parsed.error.issues[0].path[0];
      setError(field === 'legalName' ? 'Indiquez la raison sociale.' : field === 'sectors' ? 'Indiquez au moins un domaine, 50 au maximum (200 caractères par ligne).'
        : field === 'skills' ? 'Les compétences sont limitées à 200 lignes de 200 caractères.' : 'Choisissez au moins un pays d’intervention.');
      return;
    }
    setBusy(true);
    try { await onSave(parsed.data); } catch (failure) {
      const status = failure instanceof ApiError ? failure.status : 0;
      setError(status === 409 ? 'Une autre personne a modifié ce profil. Rechargez la page pour voir sa version avant d’enregistrer.' : status === 403 ? 'Votre rôle ne permet pas de modifier ce profil.' : 'Le profil n’a pas été enregistré. Réessayez.');
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <fieldset disabled={readOnly || busy} className="space-y-6">
        <legend className="sr-only">Profil d’entreprise</legend>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="legal-name">Raison sociale</Label><Input id="legal-name" value={legalName} onChange={event => setLegalName(event.target.value)} required maxLength={200} autoComplete="organization" /></div>
          <div className="space-y-1.5"><Label htmlFor="country">Pays du siège</Label>
            <Select value={country} onValueChange={setCountry} disabled={readOnly || busy}>
              <SelectTrigger id="country" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{homeCountries.map(item => <SelectItem key={item.code} value={item.code}>{item.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="sectors">Domaines d’activité</Label>
            <Textarea id="sectors" rows={6} value={sectors} onChange={event => setSectors(event.target.value)} required aria-describedby="sectors-help" />
            <p id="sectors-help" className="text-sm text-muted-foreground">Un par ligne. Ces mots sont recherchés dans le titre des avis.</p>
          </div>
          <div className="space-y-1.5"><Label htmlFor="skills">Compétences</Label>
            <Textarea id="skills" rows={6} value={skills} onChange={event => setSkills(event.target.value)} aria-describedby="skills-help" />
            <p id="skills-help" className="text-sm text-muted-foreground">Une par ligne, facultatif.</p>
          </div>
        </div>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Pays d’intervention</legend>
          <div className="relative grid max-h-64 gap-x-4 gap-y-3 overflow-y-auto rounded-md border p-4 sm:grid-cols-2 lg:grid-cols-3" tabIndex={0} role="group" aria-label="Liste des pays d’intervention">
            {[...africanCountries, ...extra].map(({ code, name }) => (
              <div key={code} className="flex items-center gap-2">
                <Checkbox id={`country-${code}`} checked={operating.has(code)} disabled={readOnly || busy} onCheckedChange={checked => setOperating(current => {
                  const next = new Set(current);
                  if (checked === true) next.add(code); else next.delete(code);
                  return next;
                })} />
                <Label htmlFor={`country-${code}`} className="font-normal">{name}</Label>
              </div>
            ))}
          </div>
        </fieldset>
      </fieldset>
      {error && <ErrorState message={error} />}
      {readOnly ? <p className="text-sm text-muted-foreground">Seul un propriétaire de l’entreprise peut modifier ce profil.</p> : <Button type="submit" disabled={busy}>{busy ? 'Enregistrement…' : submitLabel}</Button>}
    </form>
  );
}

export function CompanyProfileForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { companyId, company, can, selectCompany } = useCompany();
  const [creating, setCreating] = useState(false);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['profile', companyId], enabled: !!companyId, staleTime: 0,
    queryFn: () => fetchJson<{ profile: CompanyProfile; updatedAt: string }>(`/api/companies/profile?companyId=${encodeURIComponent(companyId)}`),
  });

  async function update(profile: CompanyProfile) {
    const { updatedAt } = await fetchJson<{ updatedAt: string }>('/api/companies/profile', { method: 'PUT', body: { companyId, baseUpdatedAt: data!.updatedAt, profile } });
    queryClient.setQueryData(['profile', companyId], { profile, updatedAt });
    void queryClient.invalidateQueries({ queryKey: ['opportunities', companyId] });
    toast.success('Profil enregistré.');
    router.refresh();
  }
  async function create(profile: CompanyProfile) {
    const created = await fetchJson<{ id: string }>('/api/companies', { method: 'POST', body: profile });
    toast.success('Entreprise créée.');
    setCreating(false);
    selectCompany(created.id);
  }

  if (!companyId || creating) return (
    <WorkspacePage>
      <PageHeader title="Nouvelle entreprise" description="Vous en serez propriétaire. Le profil sert à classer les avis."
        actions={companyId && <Button type="button" variant="outline" onClick={() => setCreating(false)}>Annuler</Button>} />
      <Panel title="Profil"><ProfileFields profile={emptyProfile} readOnly={false} submitLabel="Créer l’entreprise" onSave={create} /></Panel>
    </WorkspacePage>
  );
  return (
    <WorkspacePage>
      <PageHeader title="Profil d’entreprise" description={`${company?.legalName} : informations utilisées pour classer les avis.`}
        actions={<Button type="button" variant="outline" onClick={() => setCreating(true)}><Plus aria-hidden="true" />Ajouter une entreprise</Button>} />
      <Panel title="Profil">
        {isPending ? <LoadingState /> : isError ? <ErrorState message="Le profil n’a pas pu être chargé." onRetry={() => void refetch()} />
          : <ProfileFields key={data.updatedAt} profile={data.profile} readOnly={!can('company:update')} submitLabel="Enregistrer" onSave={update} />}
      </Panel>
      {!!data?.profile.references.length && (
        <Panel title="Références déclarées">
          <ul className="list-disc space-y-1 pl-5 text-sm">{data.profile.references.map(item => <li key={`${item.title}-${item.evidenceId}`} className="break-words">{item.title}</li>)}</ul>
        </Panel>
      )}
    </WorkspacePage>
  );
}
