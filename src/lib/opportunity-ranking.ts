import type { CompanyProfile } from './company-profile';
import type { TenderObservation } from './tender-observation';
const terms=(s:string)=>new Set(s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>=3));
export function rankOpportunities(profile:CompanyProfile,observations:readonly TenderObservation[],now:Date){
 if(!Number.isFinite(now.getTime())||observations.length>20_000)throw new Error('Invalid ranking input');
 const skills=terms([...profile.sectors,...profile.skills].join(' '));
 return observations.map(t=>{
 const matched=[...terms(t.title)].filter(w=>skills.has(w));
 const domain=Math.min(60,matched.length*15),geography=profile.operatingCountries.includes(t.country)?25:0;
 const remaining=t.deadlineAt?Math.floor((Date.parse(t.deadlineAt)-now.getTime())/86400000):null;
 const timing=remaining===null?0:remaining>=14?15:remaining>=7?10:remaining>=2?5:0;
 const active=t.provenance==='verified_source'&&t.status==='open'&&t.deadlineAt!==null&&Date.parse(t.deadlineAt)>now.getTime();
 const score=domain+geography+timing;
 return {sourceId:t.sourceId,externalReference:t.externalReference,title:t.title,score,components:{domain,geography,timing},matchedTerms:matched,remainingDays:remaining,priority:!active?'REVIEW' as const:score>=85?'HIGH' as const:score>=60?'MEDIUM' as const:'LOW' as const,eligibility:'unknown' as const,scoreType:'discovery_priority' as const};
 }).sort((a,b)=>Number(b.priority!=='REVIEW')-Number(a.priority!=='REVIEW')||b.score-a.score||a.externalReference.localeCompare(b.externalReference));
}
