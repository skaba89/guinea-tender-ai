/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { normalizeSourceFeed } from './source-feed';
const source={id:'pilot',origin:'https://example.invalid',country:'GN',provenance:'demo' as const};
const item={reference:'R1',title:'Marché test',issuer:'Demo',url:'/notice/1',publishedAt:null,deadlineAt:null,status:'open'};
const date='2026-12-06T00:00:00Z';
test('normalizes structured feed without inventing dates or provenance',()=>{const r=normalizeSourceFeed({items:[item]},source,date);expect(r[0].sourceUrl).toBe('https://example.invalid/notice/1');expect(r[0].provenance).toBe('demo');expect(r[0].deadlineAt).toBeNull()});
test('rejects duplicate identities and foreign origins',()=>{expect(()=>normalizeSourceFeed({items:[item,item]},source,date)).toThrow();expect(()=>normalizeSourceFeed({items:[{...item,url:'https://other.invalid/a'}]},source,date)).toThrow()});

test('rejects insecure origins and embedded credentials',()=>{expect(()=>normalizeSourceFeed({items:[item]},{...source,origin:'http://example.invalid'},date)).toThrow();expect(()=>normalizeSourceFeed({items:[{...item,url:'https://user@example.invalid/a'}]},source,date)).toThrow();});
