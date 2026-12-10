/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {probeRecHttp} from '../../scripts/probe-rec-http';
test('probe fails closed on public origin or unexpected auth status',async()=>{
 await expect(probeRecHttp('https://example.invalid')).rejects.toThrow();
 const result=await probeRecHttp('http://127.0.0.1:3302',async()=>new Response(null,{status:200}));
 expect(result.passed).toBe(false);expect(result.productionAuthorized).toBe(false);
});

test('network failures are reported rather than silently accepted',async()=>{const result=await probeRecHttp('http://127.0.0.1:3302',async()=>{throw Error('network unavailable')});expect(result.passed).toBe(false);expect(result.results.every(r=>r.actual===null&&!r.pass)).toBe(true);});
