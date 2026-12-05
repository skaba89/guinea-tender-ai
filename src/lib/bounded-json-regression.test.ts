/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { readBoundedJson } from './bounded-json';
test('rejects oversized declared body before parsing',async()=>{
 const request=new Request('https://example.invalid',{method:'POST',headers:{'content-type':'application/json','content-length':'1000'},body:'{}'});
 await expect(readBoundedJson(request,16)).rejects.toMatchObject({status:413});
});
test('counts UTF-8 bytes rather than character count',async()=>{
 const request=new Request('https://example.invalid',{method:'POST',headers:{'content-type':'application/json'},body:'"ééé"'});
 await expect(readBoundedJson(request,7)).rejects.toMatchObject({status:413});
});
test('accepts JSON media type with charset',async()=>{
 const request=new Request('https://example.invalid',{method:'POST',headers:{'content-type':'application/json; charset=utf-8'},body:'{}'});
 expect(await readBoundedJson(request,2)).toEqual({});
});
