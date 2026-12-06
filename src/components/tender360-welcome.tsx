'use client'
import { ArrowRight, Radar, ShieldCheck, Sparkles } from 'lucide-react'
import { useAppStore } from '@/lib/store'
export function Tender360Welcome(){
 const setView=useAppStore(s=>s.setActiveView)
 return <section className="relative overflow-hidden rounded-2xl bg-[#19132f] p-5 text-white sm:p-8">
  <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full border-[40px] border-violet-500/15"/>
  <div className="relative max-w-2xl space-y-4">
   <div className="flex items-center gap-2 text-xs font-semibold tracking-widest text-violet-200"><Sparkles className="h-4 w-4"/> TENDER INTELLIGENCE</div>
   <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Transformez les marchés en opportunités.</h2>
   <p className="max-w-xl text-sm leading-relaxed text-violet-100/85">Identifiez les appels d’offres pertinents, analysez leurs exigences et préparez vos candidatures avec méthode.</p>
   <div className="flex flex-wrap gap-3">
    <button type="button" onClick={()=>setView('veille')} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium hover:bg-violet-500 focus-visible:outline-2 focus-visible:outline-white"><Radar className="h-4 w-4"/> Explorer les marchés <ArrowRight className="h-4 w-4"/></button>
    <button type="button" onClick={()=>setView('analyse')} className="rounded-lg border border-violet-300/40 px-4 py-2.5 text-sm font-medium hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white">Analyse IA</button>
   </div>
   <p className="flex items-center gap-2 text-xs text-violet-200"><ShieldCheck className="h-4 w-4"/> Les décisions de candidature nécessitent une validation humaine.</p>
  </div>
 </section>
}
