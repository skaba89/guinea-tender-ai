import {writeFileSync} from 'node:fs';
import {compileProposalDraft} from '../src/lib/proposal-draft';
import {buildPdfDossier} from './build-pdf-dossier';
const target=process.argv[2];if(!target)throw Error('Output path required');
const draft=compileProposalDraft([{id:'R1',title:'Expérience',contentIds:['E1']}],[{id:'E1',text:'Références techniques approuvées',approved:true}]);
writeFileSync(target,await buildPdfDossier(draft,'GNF',[{id:'L1',quantity:2,unitPriceMinor:100,unitCostMinor:73}]),{flag:'wx'});
