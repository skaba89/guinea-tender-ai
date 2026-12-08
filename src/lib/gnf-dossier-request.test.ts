/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {buildGnfDossierRequest} from './gnf-dossier-request';
test('external dossier request excludes internal unit costs',()=>{
 const proposal={companyId:'A',requirements:[{id:'r',title:'Références',contentIds:[]}]};
 const result=buildGnfDossierRequest(proposal,[{id:'L',quantity:2,unitPriceMinor:1000,unitCostMinor:600}]);
 expect(result.lines).toEqual([{id:'L',quantity:2,unitPriceMinor:1000}]);expect(result.currency).toBe('GNF');
 expect(()=>buildGnfDossierRequest(proposal,[])).toThrow();
});

test('preserves independent requirement references and removes costs from every line',()=>{
 const proposal={companyId:'A',requirements:[{id:'r1',title:'Technique',contentIds:['E1']},{id:'r2',title:'Administration',contentIds:['E2']}]};
 const lines=[{id:'L1',quantity:2,unitPriceMinor:1000,unitCostMinor:600},{id:'L2',quantity:3,unitPriceMinor:2000,unitCostMinor:900}];
 const result=buildGnfDossierRequest(proposal,lines);
 expect(result.proposal).toEqual(proposal);
 expect(result.lines).toEqual([{id:'L1',quantity:2,unitPriceMinor:1000},{id:'L2',quantity:3,unitPriceMinor:2000}]);
 expect(JSON.stringify(result)).not.toContain('unitCostMinor');
 expect(()=>buildGnfDossierRequest({...proposal,requirements:[proposal.requirements[0],proposal.requirements[0]]},lines)).toThrow();
 expect(()=>buildGnfDossierRequest(proposal,[{...lines[0],quantity:2,unitPriceMinor:Number.MAX_SAFE_INTEGER}])).toThrow();
 expect(()=>buildGnfDossierRequest(proposal,[lines[0],lines[0]])).toThrow();
});
