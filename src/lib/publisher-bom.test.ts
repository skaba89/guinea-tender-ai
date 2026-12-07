/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {createHash} from 'node:crypto';
import {collectPublicSource} from './public-source-collector';
test('UTF-8 BOM is preserved for byte-exact snapshot digest',async()=>{
 const body=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from('{"items":[]}')]);
 const result=await collectPublicSource('world-bank',async()=>new Response(new Uint8Array(body),{headers:{'content-type':'application/json'}}));
 expect(result.sha256).toBe(createHash('sha256').update(Buffer.from(result.text,'utf8')).digest('hex'));
 expect(result.text.charCodeAt(0)).toBe(0xfeff);
});
