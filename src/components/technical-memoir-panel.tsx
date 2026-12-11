'use client';
import {useEffect,useState} from 'react';
import {AlertTriangle,FileText,Library,Loader2,Plus,Quote,ShieldAlert,ShieldCheck,Trash2,UserCheck} from 'lucide-react';
import {citedSectionBody,memoirSectionKinds,memoirSectionLabels,type MemoirExportPayload,type MemoirSectionKind} from '@/lib/technical-memoir';

type Company={id:string;legalName:string};
type Requirement={id:string;title:string;kind:MemoirSectionKind;contentIds:string[]};
type Match={id:string;title:string;excerpt:string};
const emptyRequirement=():Requirement=>({id:'exigence-1',title:'',kind:'methodology',contentIds:[]});

function editsFor(memoir:MemoirExportPayload,drafts:Record<string,string>,editorId:string){
 return memoir.sections.flatMap(section=>{
  const editedBody=drafts[section.id]??section.body;
  if(editedBody===citedSectionBody(section.citations))return [];
  return [{sectionId:section.id,version:2,previousVersion:1,editedBody,editorId}];
 });
}

export function TechnicalMemoirPanel({reviewerId}:{reviewerId:string}){
 const [companies,setCompanies]=useState<Company[]|null>(null),[companyId,setCompanyId]=useState(''),[requirements,setRequirements]=useState<Requirement[]>([emptyRequirement()]),[activeId,setActiveId]=useState('exigence-1'),[query,setQuery]=useState(''),[matches,setMatches]=useState<Match[]>([]),[searched,setSearched]=useState(false),[memoir,setMemoir]=useState<MemoirExportPayload|null>(null),[drafts,setDrafts]=useState<Record<string,string>>({}),[accepted,setAccepted]=useState<Set<string>>(new Set()),[loadError,setLoadError]=useState(false),[searchError,setSearchError]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[searching,setSearching]=useState(false);
 const active=requirements.find(requirement=>requirement.id===activeId)??requirements[0];
 const dirty=!!memoir&&memoir.sections.some(section=>(drafts[section.id]??section.body)!==section.body);
 const needsAcceptance=(section:MemoirExportPayload['sections'][number])=>{
  const text=drafts[section.id]??section.body;
  return text!==citedSectionBody(section.citations)||section.unverified;
 };
 useEffect(()=>{const abort=new AbortController();fetch('/api/companies',{cache:'no-store',signal:abort.signal}).then(async response=>{if(!response.ok)throw Error();const list:Company[]=await response.json();if(!Array.isArray(list))throw Error();if(!abort.signal.aborted){setCompanies(list);setCompanyId(list[0]?.id||'')}}).catch(()=>{if(!abort.signal.aborted)setLoadError(true)});return()=>abort.abort()},[]);
 function resetResult(){setMemoir(null);setDrafts({});setAccepted(new Set());setError('')}
 function updateActive(patch:Partial<Requirement>){setRequirements(list=>list.map(requirement=>requirement.id===active.id?{...requirement,...patch}:requirement));resetResult()}
 async function search(){
  if(searching||busy||!companyId||query.trim().length<3)return;
  setSearching(true);setSearchError(false);setMatches([]);setSearched(false);
  try{const response=await fetch('/api/knowledge/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({companyId,query,limit:10})});if(!response.ok)throw Error();const payload=await response.json();if(!Array.isArray(payload.matches))throw Error();setMatches(payload.matches);setSearched(true)}
  catch{setSearchError(true)}
  finally{setSearching(false)}
 }
 async function submit(mode:'compile'|'revise'|'validate'){
  if(busy||!companyId)return;
  if(requirements.some(requirement=>!requirement.title.trim())){setError('Chaque exigence du DAO doit avoir un intitulé.');return}
  if(mode!=='compile'&&!reviewerId.trim()){setError('Un relecteur identifié est requis pour cette action.');return}
  const edits=mode==='compile'||!memoir?[]:editsFor(memoir,drafts,reviewerId);
  const requestMode=mode==='revise'&&edits.length===0?'compile':mode;
  if(requestMode==='validate'&&memoir){
   const pending=memoir.sections.filter(needsAcceptance).map(section=>section.id);
   if(pending.some(id=>!accepted.has(id))){setError('Acceptez explicitement chaque section non vérifiée avant la validation.');return}
  }
  setBusy(true);setError('');
  try{
   const body:Record<string,unknown>={companyId,requirements};
   if(requestMode!=='compile'&&edits.length)body.edits=edits;
   if(requestMode==='validate')body.validation={reviewerId,acceptUnverifiedSectionIds:[...accepted]};
   const response=await fetch('/api/proposals/memoir',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(!response.ok)throw Error();
   const payload=await response.json() as MemoirExportPayload;
   if(!payload||payload.submissionAuthorized!==false||!Array.isArray(payload.sections)||payload.sections.length===0||payload.sections.some(section=>!section||typeof section.body!=='string'||!Array.isArray(section.citations)||!Array.isArray(section.unverifiedClaims)))throw Error();
   setMemoir(payload);
   setDrafts(Object.fromEntries(payload.sections.map(section=>[section.id,section.body])));
   setAccepted(new Set());
  }catch{setError('Le mémoire n’a pas pu être composé. Vérifiez les exigences, les droits et les références approuvées.')}
  finally{setBusy(false)}
 }
 return <section id="memoire-technique" className="max-w-5xl mx-auto px-4 sm:px-8 pb-12 space-y-5" aria-labelledby="memoir-heading">
  <header className="rounded-3xl bg-gradient-to-br from-[#19132f] to-[#633bb0] text-white p-8">
   <p className="text-xs uppercase tracking-widest text-violet-200">DSIG · Tender360 Africa</p>
   <div className="mt-2 flex items-center gap-3"><FileText className="h-7 w-7" aria-hidden="true"/><h2 id="memoir-heading" className="text-3xl font-semibold">Mémoire technique</h2></div>
   <p className="mt-3 text-violet-100">Rédaction ancrée sur les références approuvées de l’entreprise. Une exigence sans citation reste non vérifiée. La soumission externe reste bloquée.</p>
  </header>
  {loadError?<p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-900">Les entreprises ne sont pas disponibles pour le moment.</p>:companies===null?<p role="status" className="rounded-xl border p-4 flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>Chargement des entreprises…</p>:companies.length===0?<p className="rounded-xl border p-4">Aucune entreprise n’est rattachée à cette session.</p>:<fieldset disabled={busy} className="rounded-2xl border bg-card p-5 space-y-4">
   <label className="block text-sm">Entreprise<select className="mt-1 block w-full rounded-xl border p-3" value={companyId} onChange={event=>{setCompanyId(event.target.value);setRequirements([emptyRequirement()]);setActiveId('exigence-1');setQuery('');setMatches([]);setSearched(false);resetResult()}}>{companies.map(company=><option key={company.id} value={company.id}>{company.legalName}</option>)}</select></label>
   <div className="space-y-3">
    <h3 className="font-semibold">Exigences du DAO</h3>
    <label className="block text-sm">Exigence sélectionnée<select className="mt-1 block w-full rounded-xl border p-3" value={active.id} onChange={event=>{setActiveId(event.target.value);setQuery('');setMatches([]);setSearched(false)}}>{requirements.map((requirement,index)=><option key={requirement.id} value={requirement.id}>{index+1}. {requirement.title||'Nouvelle exigence'} · {memoirSectionLabels[requirement.kind]}</option>)}</select></label>
    <div className="flex flex-wrap gap-2">
     <button type="button" className="rounded-xl border p-3 inline-flex items-center gap-2" disabled={requirements.length>=40} onClick={()=>{const id=crypto.randomUUID();setRequirements(list=>[...list,{id,title:'',kind:'methodology',contentIds:[]}]);setActiveId(id);resetResult()}}><Plus className="h-4 w-4" aria-hidden="true"/>Ajouter une exigence</button>
     <button type="button" className="rounded-xl border p-3 inline-flex items-center gap-2" disabled={requirements.length===1} onClick={()=>{const next=requirements.filter(requirement=>requirement.id!==active.id);setRequirements(next);setActiveId(next[0].id);resetResult()}}><Trash2 className="h-4 w-4" aria-hidden="true"/>Supprimer cette exigence</button>
    </div>
    <label className="block text-sm">Intitulé<input className="mt-1 block w-full rounded-xl border p-3" maxLength={500} value={active.title} onChange={event=>updateActive({title:event.target.value})}/></label>
    <label className="block text-sm">Type de section<select className="mt-1 block w-full rounded-xl border p-3" value={active.kind} onChange={event=>updateActive({kind:event.target.value as MemoirSectionKind})}>{memoirSectionKinds.map(kind=><option key={kind} value={kind}>{memoirSectionLabels[kind]}</option>)}</select></label>
    <p className="text-sm">{active.contentIds.length}/30 référence(s) approuvée(s) rattachée(s).</p>
    {active.contentIds.length>0&&<ul className="flex flex-wrap gap-2">{active.contentIds.map(contentId=><li key={contentId}><button type="button" className="rounded-full border px-3 py-1 text-xs" onClick={()=>updateActive({contentIds:active.contentIds.filter(id=>id!==contentId)})}>Retirer {contentId}</button></li>)}</ul>}
   </div>
   <div className="space-y-3">
    <h3 className="font-semibold flex items-center gap-2"><Library className="h-4 w-4" aria-hidden="true"/>Bibliothèque approuvée</h3>
    <label className="block text-sm">Recherche<input className="mt-1 block w-full rounded-xl border p-3" maxLength={1000} value={query} onChange={event=>{setQuery(event.target.value);setMatches([]);setSearched(false);setSearchError(false)}}/></label>
    <button type="button" className="rounded-xl border p-3" disabled={!companyId||query.trim().length<3||searching} onClick={search}>{searching?'Recherche…':'Rechercher'}</button>
    {searchError&&<p role="alert">La recherche de références est indisponible.</p>}
    {searched&&!searching&&matches.length===0&&!searchError&&<p>Aucune référence approuvée à afficher pour cette recherche.</p>}
    {matches.map(match=><label key={match.id} className="block rounded-xl border p-3 text-sm"><input type="checkbox" checked={active.contentIds.includes(match.id)} disabled={!active.contentIds.includes(match.id)&&active.contentIds.length>=30} onChange={event=>updateActive({contentIds:event.target.checked?[...active.contentIds,match.id]:active.contentIds.filter(id=>id!==match.id)})}/> {match.title}<span className="mt-2 block text-muted-foreground">{match.excerpt}</span></label>)}
   </div>
   <button type="button" className="rounded-xl bg-violet-700 text-white p-3 font-semibold disabled:opacity-50" disabled={!companyId||requirements.some(requirement=>!requirement.title.trim())} onClick={()=>submit('compile')}>{busy?'Composition…':'Composer depuis les références approuvées'}</button>
   <p className="text-xs text-muted-foreground">Composer remplace une révision locale par les seules citations approuvées. Aucun PDF n’est produit ici.</p>
  </fieldset>}
  {error&&<p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-900">{error}</p>}
  {companies&&companies.length>0&&busy&&!memoir&&<p role="status" className="rounded-xl border p-4 flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>Composition du mémoire…</p>}
  {companies&&companies.length>0&&!busy&&!memoir&&<p className="rounded-xl border border-dashed p-4 text-sm">Aucun mémoire composé. Décrivez les exigences du DAO, rattachez des références approuvées, puis lancez la composition.</p>}
  {memoir&&<div className="space-y-4" aria-busy={busy}>
   <div className="flex flex-wrap items-center justify-between gap-3">
    <h3 className="text-xl font-semibold">Sections · version {memoir.version}</h3>
    <p className="text-sm">{memoir.validated?'Relecture humaine enregistrée':'Relecture humaine encore requise'} · Soumission externe non autorisée</p>
   </div>
   <p className="text-sm text-muted-foreground">Source : connaissances approuvées de l’entreprise. Compilation déterministe, sans modèle génératif. Le payload reste destiné à la Document Factory.</p>
   {memoir.sections.map(section=>{
    const text=drafts[section.id]??section.body;
    const accept=needsAcceptance(section);
    return <article key={section.id} className="rounded-2xl border p-5 space-y-3">
     <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="text-xs uppercase tracking-wide text-muted-foreground">{memoirSectionLabels[section.kind]} · v{section.version}</p><h4 className="text-lg font-semibold">{section.title}</h4></div>
      {section.status==='cited'&&!accept?<p className="inline-flex items-center gap-1 text-sm text-emerald-800"><ShieldCheck className="h-4 w-4" aria-hidden="true"/>Citée</p>:<p className="inline-flex items-center gap-1 text-sm text-amber-800"><ShieldAlert className="h-4 w-4" aria-hidden="true"/>Relecture requise</p>}
     </header>
     {section.citations.length>0?<div className="space-y-2"><ul className="flex flex-wrap gap-2">{section.citations.map(citation=><li key={citation.id} className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-1 text-xs"><Quote className="h-3 w-3" aria-hidden="true"/>{citation.id}</li>)}</ul>{section.citations.map(citation=><blockquote key={citation.id} className="border-l-2 border-violet-300 pl-3 text-sm whitespace-pre-wrap">{citation.text}</blockquote>)}</div>:<p className="text-sm">Aucune citation approuvée.</p>}
     {section.unverifiedClaims.length>0&&<div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p className="flex items-center gap-2 font-medium"><AlertTriangle className="h-4 w-4" aria-hidden="true"/>Affirmations non vérifiées</p><ul className="mt-2 list-disc pl-5 space-y-1">{section.unverifiedClaims.map((claim,index)=><li key={`${section.id}-${index}`}>{claim}</li>)}</ul></div>}
     <label className="block text-sm">Texte de la section<textarea className="mt-1 block min-h-28 w-full rounded-xl border p-3" maxLength={20000} value={text} onChange={event=>setDrafts(current=>({...current,[section.id]:event.target.value}))}/></label>
     {accept&&<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={accepted.has(section.id)} onChange={event=>setAccepted(current=>{const next=new Set(current);if(event.target.checked)next.add(section.id);else next.delete(section.id);return next})}/>J’accepte explicitement les affirmations non vérifiées de cette section.</label>}
    </article>;
   })}
   <div className="rounded-2xl border p-5 space-y-3">
    <h3 className="font-semibold flex items-center gap-2"><UserCheck className="h-4 w-4" aria-hidden="true"/>Validation humaine</h3>
    <p className="text-sm">La validation enregistre la relecture de cette version par le relecteur de la session. Elle ne dépose pas le dossier.</p>
    <p className="text-sm break-all">Relecteur : {reviewerId}</p>
    {memoir.validated&&memoir.validation.reviewerId&&<p className="flex items-center gap-2 text-sm"><ShieldCheck className="h-4 w-4" aria-hidden="true"/>Relecture enregistrée pour la version {memoir.version}. Soumission externe non autorisée.</p>}
    <div className="flex flex-wrap gap-2">
     <button type="button" className="rounded-xl border p-3 disabled:opacity-50" disabled={busy||!dirty} onClick={()=>submit('revise')}>Enregistrer la révision</button>
     <button type="button" className="rounded-xl bg-violet-700 text-white p-3 font-semibold disabled:opacity-50" disabled={busy||!reviewerId.trim()||memoir.sections.some(section=>needsAcceptance(section)&&!accepted.has(section.id))} onClick={()=>submit('validate')}>Valider la relecture humaine</button>
    </div>
   </div>
  </div>}
 </section>;
}
