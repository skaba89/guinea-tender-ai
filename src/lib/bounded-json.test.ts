/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { readBoundedJson } from './bounded-json';
const req=(body:string,type='application/json')=>new Request('https://example.invalid',{method:'POST',headers:{'content-type':type},body});
test('accepts valid JSON within limit',async()=>expect(await readBoundedJson(req('{"ok":true}'),32)).toEqual({ok:true}));
test('rejects oversized streamed body',async()=>{await expect(readBoundedJson(req('{"long":"abcdef"}'),8)).rejects.toMatchObject({status:413})});
test('rejects invalid JSON and media type',async()=>{await expect(readBoundedJson(req('{'))).rejects.toMatchObject({status:400});await expect(readBoundedJson(req('{}','text/plain'))).rejects.toMatchObject({status:415})});
