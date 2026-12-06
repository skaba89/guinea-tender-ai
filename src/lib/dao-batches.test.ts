/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { prepareDaoBatches } from './dao-batches';
test('preserves ordered page numbers and batches within extraction limits',()=>{const pages=Array.from({length:10},(_,i)=>({page:i+1,text:'a'.repeat(20000)}));const r=prepareDaoBatches([...pages].reverse());expect(r.batches.map(b=>b.length)).toEqual([4,4,2]);expect(r.fingerprint).toBe(prepareDaoBatches(pages).fingerprint);expect(r.inventoryComplete).toBe(false)});
test('rejects missing pages and changes fingerprint on content change',()=>{expect(()=>prepareDaoBatches([{page:2,text:'x'}])).toThrow();expect(prepareDaoBatches([{page:1,text:'a'}]).fingerprint).not.toBe(prepareDaoBatches([{page:1,text:'b'}]).fingerprint)});
