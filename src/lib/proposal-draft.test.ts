/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { compileProposalDraft } from './proposal-draft';
test('uses approved content with traceable references',()=>{const r=compileProposalDraft([{id:'R1',title:'Experience',contentIds:['E1']}],[{id:'E1',text:'Approved reference',approved:true}]);expect(r.sections[0].citations).toEqual([{id:'E1',text:'Approved reference'}]);expect(r.submissionAuthorized).toBe(false)});
test('does not disclose unapproved content or invent missing answers',()=>{const r=compileProposalDraft([{id:'R1',title:'Experience',contentIds:['E1','E2']}],[{id:'E1',text:'Secret draft',approved:false}]);expect(r.sections[0].status).toBe('needs_review');expect(r.sections[0].citations).toEqual([]);expect(r.sections[0].missing).toEqual(['E1','E2'])});

test('keeps evidence separate across requirements',()=>{const r=compileProposalDraft([{id:'a',title:'A',contentIds:['x']},{id:'b',title:'B',contentIds:['y']}],[{id:'x',text:'Approved',approved:true},{id:'y',text:'Private',approved:false}]);expect(r.sections[0].citations.map(c=>c.id)).toEqual(['x']);expect(r.sections[1].citations).toEqual([]);expect(r.sections[1].status).toBe('needs_review');expect(r.submissionAuthorized).toBe(false);});
