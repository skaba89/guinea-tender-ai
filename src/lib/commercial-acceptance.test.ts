/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {acceptanceDomains,assessCommercialAcceptance} from './commercial-acceptance';
test('empty or fixture evidence cannot qualify a release',()=>{
 const commit='a'.repeat(40);
 expect(assessCommercialAcceptance(commit,[]).domains.length).toBe(10);
 expect(assessCommercialAcceptance(commit,[{domain:'collection',commit,result:'pass',kind:'fixture',reference:'fixture'}]).evidenceComplete).toBe(false);
 expect(assessCommercialAcceptance(commit,[]).productionAuthorized).toBe(false);
});
test('failed evidence takes precedence and previous commit is excluded',()=>{
 const commit='a'.repeat(40);
 const r=assessCommercialAcceptance(commit,[{domain:'finance',commit,result:'pass',kind:'integration',reference:'run1'},{domain:'finance',commit,result:'fail',kind:'integration',reference:'run2'},{domain:'offline',commit:'b'.repeat(40),result:'pass',kind:'integration',reference:'old'}]);
 expect(r.domains.find(d=>d.domain==='finance')?.status).toBe('failed');
 expect(r.domains.find(d=>d.domain==='offline')?.status).toBe('missing');
 expect(acceptanceDomains.length).toBe(10);
});

test('a current release fixture failure blocks qualification even with passing integration',()=>{const commit='a'.repeat(40);const r=assessCommercialAcceptance(commit,[{domain:'finance',commit,result:'pass',kind:'integration',reference:'run1'},{domain:'finance',commit,result:'fail',kind:'fixture',reference:'run2'}]);expect(r.domains.find(d=>d.domain==='finance')?.status).toBe('failed');expect(r.evidenceComplete).toBe(false);});
