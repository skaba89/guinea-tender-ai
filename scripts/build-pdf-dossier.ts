import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {renderProposalDocument} from '../src/lib/proposal-document';
import {renderProposalDocx} from '../src/lib/proposal-docx';
import {renderFinancialXlsx} from '../src/lib/financial-xlsx';
import {buildDraftPackage} from '../src/lib/draft-package';
import type {compileProposalDraft} from '../src/lib/proposal-draft';
import type {QuoteLine} from '../src/lib/quotation';
// Trusted worker only; launch inside a non-root offline sandbox.
export async function buildPdfDossier(draft:ReturnType<typeof compileProposalDraft>,currency:string,lines:readonly QuoteLine[]){
 if(process.getuid?.()===0)throw Error('PDF worker must run as non-root');
 const dir=await mkdtemp(join(tmpdir(),'t360-pdf-'));
 try{
 const readiness={status:'DRAFT',submissionAuthorized:false,requiresHumanReview:true,requirements:draft.sections.map(s=>({id:s.id,title:s.title,status:s.status,referenceIds:s.citations.map(c=>c.id),missingReferenceIds:s.missing}))};
 const title='Dossier de candidature — brouillon',html=renderProposalDocument(title,draft);
 const source=join(dir,'proposal.html'),target=join(dir,'proposal.pdf');
 await writeFile(source,html,{mode:0o600,flag:'wx'});
 await promisify(execFile)('python3',['scripts/render-proposal-pdf.py',source,target],{timeout:45000,maxBuffer:65536});
 const pdf=await readFile(target);if(!pdf.subarray(0,5).equals(Buffer.from('%PDF-'))||pdf.length>10*1024*1024)throw Error('Invalid PDF');
 return buildDraftPackage([{name:'proposal.pdf',content:pdf},{name:'proposal.docx',content:renderProposalDocx(title,draft)},{name:'financial.xlsx',content:renderFinancialXlsx(currency,lines)},{name:'proposal.html',content:Buffer.from(html)},{name:'readiness.json',content:Buffer.from(JSON.stringify(readiness,null,2))}]);
 }finally{await rm(dir,{recursive:true,force:true})}
}
