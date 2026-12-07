/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {buildGnfDossierRequest} from './gnf-dossier-request';
test('external dossier request excludes internal unit costs',()=>{
 const proposal={companyId:'A',requirements:[{id:'r',title:'Références',contentIds:[]}]};
 const result=buildGnfDossierRequest(proposal,[{id:'L',quantity:2,unitPriceMinor:1000,unitCostMinor:600}]);
 expect(result.lines).toEqual([{id:'L',quantity:2,unitPriceMinor:1000}]);expect(result.currency).toBe('GNF');
 expect(()=>buildGnfDossierRequest(proposal,[])).toThrow();
});
