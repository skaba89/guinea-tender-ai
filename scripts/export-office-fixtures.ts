import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {compileProposalDraft} from '../src/lib/proposal-draft';
import {renderProposalDocx} from '../src/lib/proposal-docx';
import {renderFinancialXlsx} from '../src/lib/financial-xlsx';
import {renderPriceSchedule} from '../src/lib/bpu-dqe';
const dir=process.argv[2];if(!dir)throw Error('Fixture directory required');mkdirSync(dir,{recursive:true});
const draft=compileProposalDraft([{id:'R1',title:'Expérience',contentIds:['E1','E2']}],[{id:'E1',text:'Équipe & expérience <validée>',approved:true}]);
writeFileSync(join(dir,'proposal.docx'),renderProposalDocx('Offre pilote',draft));
writeFileSync(join(dir,'financial.xlsx'),renderFinancialXlsx('GNF',[{id:'=1+1',quantity:2,unitPriceMinor:100,unitCostMinor:73}]));
const schedule = {
  companyName: 'Entreprise de démonstration', title: 'Réseau informatique du siège', tenderTitle: 'Fourniture et installation du réseau informatique', currency: 'GNF', version: 3, issuedOn: '2026-12-12', validated: false, discountBasisPoints: 250,
  taxes: [{ id: 't1', label: 'Taxe de démonstration', rateBasisPoints: 1800 }, { id: 't2', label: 'Contribution de démonstration', rateBasisPoints: 75 }],
  lines: [
    { id: 'l1', reference: 'R-01', designation: 'Câble cuivre catégorie 6A, fourniture et pose sous goulotte', unit: 'ml', quantity: '1250.5', unitPriceMinor: '18750', discountBasisPoints: 0 },
    { id: 'l2', reference: '=1+1', designation: 'Commutateur 48 ports administrable', unit: 'u', quantity: '4', unitPriceMinor: '12500000', discountBasisPoints: 500 },
    { id: 'l3', reference: 'R-03', designation: 'Configuration, recette et transfert de compétences', unit: 'jour', quantity: '7.25', unitPriceMinor: '3333333', discountBasisPoints: 0 },
    { id: 'l4', reference: 'R-04', designation: 'Arrondi', unit: 'u', quantity: '1.005', unitPriceMinor: '1000', discountBasisPoints: 1250 },
  ],
};
for (const kind of ['bpu', 'dqe'] as const) writeFileSync(join(dir, `${kind}.xlsx`), renderPriceSchedule(kind, schedule));
writeFileSync(join(dir, 'dqe-eur.xlsx'), renderPriceSchedule('dqe', { ...schedule, currency: 'EUR', validated: true, taxes: [], discountBasisPoints: 0 }));
