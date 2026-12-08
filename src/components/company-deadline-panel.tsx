'use client';
import {useEffect,useState} from 'react';
type Alert={key:string;title:string;deadlineAt:string;remainingHours:number};
export function CompanyDeadlinePanel({companyId}:{companyId:string}){
 return <CompanyDeadlinePanelContent key={companyId} companyId={companyId}/>;
}
function CompanyDeadlinePanelContent({companyId}:{companyId:string}){
 const [alerts,setAlerts]=useState<Alert[]|null>(null),[error,setError]=useState(false);
 useEffect(()=>{const abort=new AbortController();fetch('/api/companies/deadlines?companyId='+encodeURIComponent(companyId),{cache:'no-store',signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.alerts))throw Error();if(!abort.signal.aborted)setAlerts(data.alerts)}).catch(()=>{if(!abort.signal.aborted)setError(true)});return()=>abort.abort()},[companyId]);
 return <section className="rounded-xl border p-5 space-y-3"><h2 className="text-xl font-semibold">Échéances prioritaires</h2><p className="text-sm text-muted-foreground">Opportunités correspondant au profil de l’entreprise · 7 prochains jours · éligibilité à vérifier</p>{error?<p role="alert">Échéances indisponibles.</p>:alerts===null?<p role="status">Chargement…</p>:alerts.length===0?<p>Aucune échéance correspondante.</p>:<ul className="space-y-2">{alerts.map(a=><li key={a.key} className="rounded-lg border p-3"><strong>{a.title}</strong><p className="text-sm">{a.remainingHours} h restantes · {new Date(a.deadlineAt).toLocaleString('fr-GN',{timeZone:'Africa/Conakry'})} (Conakry)</p></li>)}</ul>}</section>
}
