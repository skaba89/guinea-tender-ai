/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { collectPublicSource } from './public-source-collector';
test('uses fixed official endpoint and rejects redirects',async()=>{const mock=(async(url:unknown,init:RequestInit)=>{expect(String(url)).toStartWith('https://search.worldbank.org/');expect(init.redirect).toBe('error');return new Response('{"notices":{}}',{headers:{'content-type':'application/json'}})});const r=await collectPublicSource('world-bank',mock);expect(r.sha256.length).toBe(64);expect(r.kind).toBe('json')});
test('rejects invalid publisher content type and oversized response',async()=>{const wrong=(async()=>new Response('x',{headers:{'content-type':'text/plain'}}));await expect(collectPublicSource('dgcmp-guinea',wrong)).rejects.toThrow();const large=(async()=>new Response('a'.repeat(2*1024*1024+1),{headers:{'content-type':'text/html'}}));await expect(collectPublicSource('dgcmp-guinea',large)).rejects.toThrow()});

test('rejects empty or malformed publisher JSON without rewriting valid evidence',async()=>{
 const reply=(body:string)=>async()=>new Response(body,{headers:{'content-type':'application/json'}});
 for(const body of ['','   ','{broken','null','42'])await expect(collectPublicSource('world-bank',reply(body))).rejects.toThrow();
 const result=await collectPublicSource('world-bank',reply('\ufeff{"notices":{}}'));
 expect(result.text).toBe('\ufeff{"notices":{}}');
});
