import type { compileProposalDraft } from './proposal-draft';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function renderProposalDocument(title:string,draft:ReturnType<typeof compileProposalDraft>){
 if(!title.trim()||title.length>500||draft.sections.length>300)throw new Error('Invalid document');
 const sections=draft.sections.map(s=>'<section><h2>'+escape(s.title)+'</h2><p class="status">'+(s.status==='drafted'?'Brouillon à relire':'Informations à compléter')+'</p>'+s.citations.map(c=>'<div class="evidence"><p>'+escape(c.text)+'</p><small>Référence : '+escape(c.id)+'</small></div>').join('')+(s.missing.length?'<p>Références manquantes : '+escape(s.missing.join(', '))+'</p>':'')+'</section>').join('');
 const ready=draft.sections.filter(s=>s.status==='drafted').length;
 const summary='<section aria-label="Synthèse de préparation"><h2>Synthèse de préparation</h2><p>Exigences documentées : '+ready+' / '+draft.sections.length+'</p><p>Exigences à compléter : '+(draft.sections.length-ready)+'</p><p>Les références disponibles ne constituent pas une certification de conformité.</p></section>';
 const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escape(title)+'</title><style>body{font:15px system-ui,sans-serif;line-height:1.6;color:#242238;max-width:820px;margin:40px auto;padding:24px}header{border-bottom:3px solid #7954de}h1,h2{color:#241b48}.status,small{color:#555}.evidence{border-left:3px solid #7954de;padding-left:16px;white-space:pre-wrap}section{margin:28px 0;break-inside:avoid}@media print{body{margin:0;padding:0}}</style></head><body><header><p>Tender360 Africa | DSIG Consulting</p><h1>'+escape(title)+'</h1><p>BROUILLON — Validation humaine obligatoire. Soumission non autorisée.</p></header>'+summary+sections+'</body></html>';
 if(Buffer.byteLength(html,'utf8')>5*1024*1024)throw new Error('Document too large');
 return html;
}
