/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {inflateRawSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {compileProposalDraft} from './proposal-draft';
import {buildCompleteDossier} from './complete-dossier';
test('combined archive contains native Office files and correct manifest hashes',()=>{
 const draft=compileProposalDraft([{id:'R',title:'Experience',contentIds:['E']}],[{id:'E',text:'Approved',approved:true}]);
 const zip=buildCompleteDossier(draft,'GNF',[{id:'L1',quantity:2,unitPriceMinor:100,unitCostMinor:30}]);
 const entries=new Map<string,Buffer>();let p=0;
 while(zip.readUInt32LE(p)===0x04034b50){const n=zip.readUInt16LE(p+26),size=zip.readUInt32LE(p+18);entries.set(zip.subarray(p+30,p+30+n).toString(),inflateRawSync(zip.subarray(p+30+n,p+30+n+size)));p+=30+n+size}
 expect(entries.get('proposal.docx')?.readUInt32LE(0)).toBe(0x04034b50);expect(entries.get('financial.xlsx')?.readUInt32LE(0)).toBe(0x04034b50);
 const manifest=JSON.parse(entries.get('manifest.json')!.toString());expect(manifest.submissionAuthorized).toBe(false);expect(manifest.files.length).toBe(4);
 const readiness=JSON.parse(entries.get('readiness.json')!.toString());expect(readiness.submissionAuthorized).toBe(false);expect(readiness.requirements).toEqual([{id:'R',title:'Experience',status:'drafted',referenceIds:['E'],missingReferenceIds:[]}]);
 for(const f of manifest.files)expect(createHash('sha256').update(entries.get(f.name)!).digest('hex')).toBe(f.sha256);
});

test('archive records missing evidence across multiple requirements',()=>{const draft=compileProposalDraft([{id:'A',title:'Technique',contentIds:['E']},{id:'B',title:'Administration',contentIds:['M']}],[{id:'E',text:'Approved',approved:true}]);const zip=buildCompleteDossier(draft,'GNF',[{id:'L1',quantity:2,unitPriceMinor:100,unitCostMinor:30},{id:'L2',quantity:3,unitPriceMinor:200,unitCostMinor:50}]);let p=0;const entries=new Map<string,Buffer>();while(zip.readUInt32LE(p)===0x04034b50){const n=zip.readUInt16LE(p+26),size=zip.readUInt32LE(p+18);entries.set(zip.subarray(p+30,p+30+n).toString(),inflateRawSync(zip.subarray(p+30+n,p+30+n+size)));p+=30+n+size}const report=JSON.parse(entries.get('readiness.json')!.toString());expect(report.requirements[1].missingReferenceIds).toEqual(['M']);expect(report.requirements[1].status).toBe('needs_review');expect(report.submissionAuthorized).toBe(false);});
