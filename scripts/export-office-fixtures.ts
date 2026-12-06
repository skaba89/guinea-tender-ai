import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {compileProposalDraft} from '../src/lib/proposal-draft';
import {renderProposalDocx} from '../src/lib/proposal-docx';
import {renderFinancialXlsx} from '../src/lib/financial-xlsx';
const dir=process.argv[2];if(!dir)throw Error('Fixture directory required');mkdirSync(dir,{recursive:true});
const draft=compileProposalDraft([{id:'R1',title:'Expérience',contentIds:['E1','E2']}],[{id:'E1',text:'Équipe & expérience <validée>',approved:true}]);
writeFileSync(join(dir,'proposal.docx'),renderProposalDocx('Offre pilote',draft));
writeFileSync(join(dir,'financial.xlsx'),renderFinancialXlsx('GNF',[{id:'=1+1',quantity:2,unitPriceMinor:100,unitCostMinor:73}]));
