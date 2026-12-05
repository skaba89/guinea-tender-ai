export type DossierRequirement = { id:string; title:string; mandatory:boolean; section:'administrative'|'technical'|'financial'; evidenceId?:string };
export function buildDossierManifest(requirements:readonly DossierRequirement[], inventoryComplete:boolean) {
  const ids=new Set<string>();
  const entries=requirements.map(r=>{
    if(!r.id.trim() || !r.title.trim() || ids.has(r.id) || typeof r.mandatory!=='boolean' || !['administrative','technical','financial'].includes(r.section)) throw new Error('Invalid dossier requirement');
    ids.add(r.id);
    return { ...r, status:r.evidenceId?.trim()?'evidence_linked' as const:'missing' as const };
  });
  const missingMandatory=entries.filter(e=>e.mandatory && e.status==='missing').map(e=>e.id);
  return { entries, missingMandatory, inventoryComplete, readyForHumanReview:inventoryComplete===true && entries.length>0 && missingMandatory.length===0, submissionAuthorized:false as const };
}
