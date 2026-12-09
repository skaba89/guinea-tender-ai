/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { compileProposalDraft } from './proposal-draft';
import { renderProposalDocument } from './proposal-document';
test('exports traceable draft and explicit review warning',()=>{const draft=compileProposalDraft([{id:'R1',title:'Experience',contentIds:['E1','E2']}],[{id:'E1',text:'Approved',approved:true}]);const html=renderProposalDocument('Offre test',draft);expect(html).toContain('Référence : E1');expect(html).toContain('Références manquantes : E2');expect(html).toContain('Soumission non autorisée')});
test('escapes untrusted HTML in document content',()=>{const draft=compileProposalDraft([{id:'R1',title:'<script>',contentIds:['E1']}],[{id:'E1',text:'<img src=x onerror=alert(1)>',approved:true}]);const html=renderProposalDocument('<script>',draft);expect(html).not.toContain('<script>');expect(html).not.toContain('<img');expect(html).toContain('&lt;script&gt;')});

test('summarizes documented and incomplete requirements without certifying compliance',()=>{
 const draft=compileProposalDraft([{id:'R1',title:'Technique',contentIds:['E1']},{id:'R2',title:'Administration',contentIds:[]}],[{id:'E1',text:'Approved',approved:true}]);
 const html=renderProposalDocument('Offre',draft);
 expect(html).toContain('Exigences documentées : 1 / 2');expect(html).toContain('Exigences à compléter : 1');expect(html).toContain('Soumission non autorisée');
});
