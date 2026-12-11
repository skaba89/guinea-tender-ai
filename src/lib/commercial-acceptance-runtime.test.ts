/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {acceptanceDomains,assessCommercialAcceptance} from './commercial-acceptance';
test('all ten commercial domains require qualifying evidence for the same candidate',()=>{
 const commit='a'.repeat(40);
 const kinds={collection:'live',ai:'sandbox',vault:'integration',documents:'integration',finance:'integration',collaboration:'integration',notifications:'sandbox',offline:'integration',billing:'sandbox',operations:'integration'} as const;
 const records=acceptanceDomains.map(domain=>({domain,commit,result:'pass' as const,kind:kinds[domain],reference:'synthetic-contract-test'}));
 expect(assessCommercialAcceptance(commit,records).evidenceComplete).toBe(true);
 expect(assessCommercialAcceptance(commit,records).productionAuthorized).toBe(false);
 for(const domain of acceptanceDomains)expect(assessCommercialAcceptance(commit,records.filter(r=>r.domain!==domain)).evidenceComplete).toBe(false);
 expect(assessCommercialAcceptance('b'.repeat(40),records).evidenceComplete).toBe(false);
});
