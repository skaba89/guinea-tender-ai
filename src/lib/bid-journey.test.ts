/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { assessBid } from './bid-assessment';
import { weights, type Criterion, type Assessment } from './scoring';
import { buildDossierManifest } from './dossier-manifest';
import { calculateQuotation } from './quotation';
import { companyProfileSchema } from './company-profile';
const criteria=Object.fromEntries(Object.keys(weights).map(k=>[k,{value:95,evidence:'fixture'}])) as Record<Criterion,Assessment>;
const company={legalName:'Demo',country:'GN',sectors:['IT'],skills:['Data'],operatingCountries:['GN'],references:[]};
test('compliant bid journey preserves human submission gate',()=>{
  expect(companyProfileSchema.safeParse(company).success).toBe(true);
  const assessment=assessBid({criteria,requirements:[{id:'R1',mandatory:true,status:'met',evidenceId:'E1'}],requirementInventoryComplete:true});
  expect(assessment.decision).toBe('GO');
  const manifest=buildDossierManifest([{id:'R1',title:'Certificate',mandatory:true,section:'administrative',evidenceId:'E1'}],true);
  expect(manifest.readyForHumanReview).toBe(true);expect(manifest.submissionAuthorized).toBe(false);
  expect(calculateQuotation('GNF',[{id:'L1',quantity:2,unitPriceMinor:100,unitCostMinor:70}]).marginMinor).toBe(60);
});
test('high score cannot bypass missing mandatory evidence',()=>{
  expect(assessBid({criteria,requirements:[{id:'R1',mandatory:true,status:'unknown'}],requirementInventoryComplete:true}).decision).toBe('REVIEW');
  expect(buildDossierManifest([{id:'R1',title:'Certificate',mandatory:true,section:'administrative'}],true).readyForHumanReview).toBe(false);
});
