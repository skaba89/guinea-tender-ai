/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {inflateRawSync} from 'node:zlib';
import {compileProposalDraft} from './proposal-draft';
import {renderProposalDocx} from './proposal-docx';
test('native DOCX contains traceable text and no raw injected XML',()=>{
 const draft=compileProposalDraft([{id:'R1',title:'Expérience',contentIds:['E1','E2']}],[{id:'E1',text:'<unsafe>& preuve',approved:true}]);
 const zip=renderProposalDocx('Offre',draft);let offset=0;const parts=new Map<string,string>();
 while(zip.readUInt32LE(offset)===0x04034b50){const size=zip.readUInt32LE(offset+18),n=zip.readUInt16LE(offset+26);parts.set(zip.subarray(offset+30,offset+30+n).toString(),inflateRawSync(zip.subarray(offset+30+n,offset+30+n+size)).toString());offset+=30+n+size}
 const xml=parts.get('word/document.xml')!;expect(parts.has('[Content_Types].xml')).toBe(true);expect(xml).toContain('&lt;unsafe&gt;&amp; preuve');expect(xml).toContain('Référence : E1');expect(xml).toContain('E2');expect(xml).toContain('Soumission non autorisée');expect(xml).not.toContain('<unsafe>');
});
