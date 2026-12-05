import type { buildDossierManifest } from './dossier-manifest';
function cell(value:string) {
  // Neutralize spreadsheet formulas, including leading whitespace.
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/u.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g,'""') + '"';
}
export function exportDossierChecklist(manifest: ReturnType<typeof buildDossierManifest>) {
  const rows = [['ID','Title','Section','Mandatory','Evidence reference','Status'], ...manifest.entries.map(e=>[e.id,e.title,e.section,e.mandatory?'yes':'no',e.evidenceId??'',e.status])];
  return '\uFEFF'+rows.map(row=>row.map(cell).join(';')).join('\r\n')+'\r\n';
}
