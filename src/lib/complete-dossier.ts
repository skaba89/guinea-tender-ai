import type {compileProposalDraft} from './proposal-draft';
import {renderProposalDocx} from './proposal-docx';
import {renderFinancialXlsx} from './financial-xlsx';
import {renderProposalDocument} from './proposal-document';
import {buildDraftPackage} from './draft-package';
import type {QuoteLine} from './quotation';
export function buildCompleteDossier(draft:ReturnType<typeof compileProposalDraft>,currency:string,lines:readonly QuoteLine[]){
 const title='Dossier de candidature — brouillon';
 return buildDraftPackage([{name:'proposal.docx',content:renderProposalDocx(title,draft)},{name:'financial.xlsx',content:renderFinancialXlsx(currency,lines)},{name:'proposal.html',content:Buffer.from(renderProposalDocument(title,draft))}]);
}
