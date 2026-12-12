import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {complianceWorkbook,memoirDocument} from '../src/lib/document-factory/documents';
import {renderDocx} from '../src/lib/document-factory/docx';
import {dossierFixture} from './dossier-fixture';
import {renderPriceSchedule} from '../src/lib/bpu-dqe';
const dir=process.argv[2];if(!dir)throw Error('Fixture directory required');mkdirSync(dir,{recursive:true});
const input = dossierFixture(false);
input.sections[0].title = 'Équipe & expérience <validée>';
input.requirements[0].title = '=1+1';
writeFileSync(join(dir, 'proposal.docx'), renderDocx(memoirDocument(input)));
writeFileSync(join(dir, 'compliance.xlsx'), complianceWorkbook(input));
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
