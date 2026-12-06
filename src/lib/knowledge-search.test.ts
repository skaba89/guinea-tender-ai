/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { rankKnowledge } from './knowledge-search';
test('accent-insensitive search prioritizes title matches',()=>{const items=[{id:'a',title:'Autre',text:'sécurité'},{id:'b',title:'Sécurité',text:'réseau'},{id:'c',title:'Finance',text:'prix'}];expect(rankKnowledge('securite',items).map(r=>r.item.id)).toEqual(['b','a'])});
test('rejects invalid limits and returns no unrelated content',()=>{expect(rankKnowledge('finance',[])).toEqual([]);expect(()=>rankKnowledge('test',[],31)).toThrow()});
