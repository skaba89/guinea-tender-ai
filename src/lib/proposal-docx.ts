import {packageOfficeParts,xmlText} from './office-package';
import type {compileProposalDraft} from './proposal-draft';
const p=(text:string,heading=false)=>'<w:p><w:r><w:rPr><w:color w:val="'+(heading?'5935A5':'242238')+'"/><w:sz w:val="'+(heading?'32':'22')+'"/>'+(heading?'<w:b/>':'')+'</w:rPr>'+text.split(/\r?\n/).map((line,i)=>(i?'<w:br/>':'')+'<w:t xml:space="preserve">'+xmlText(line)+'</w:t>').join('')+'</w:r></w:p>';
export function renderProposalDocx(title:string,draft:ReturnType<typeof compileProposalDraft>){
 if(!title.trim()||title.length>500||draft.sections.length>300)throw Error('Invalid proposal');
 const body=[p('Tender360 Africa | DSIG Consulting',true),p(title,true),p('BROUILLON — Validation humaine obligatoire. Soumission non autorisée.'),...draft.sections.flatMap(s=>[p(s.title,true),p(s.status==='drafted'?'À relire':'Informations à compléter'),...s.citations.flatMap(c=>[p(c.text),p('Référence : '+c.id)]),...(s.missing.length?[p('Références manquantes : '+s.missing.join(', '))]:[])])].join('');
 return packageOfficeParts({
 '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
 '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
 'word/document.xml':'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>'
 });
}
