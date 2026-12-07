/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {evaluateFreshness} from './source-freshness';
test('freshness distinguishes missing, stale and impossible timestamps',()=>{
 const now=new Date('2026-12-06T12:00:00Z');
 expect(evaluateFreshness(null,now).status).toBe('missing');
 expect(evaluateFreshness(new Date('2026-12-05T12:00:00Z'),now).status).toBe('fresh');
 expect(evaluateFreshness(new Date('2026-12-05T11:00:00Z'),now).status).toBe('stale');
 expect(evaluateFreshness(new Date('2026-12-06T13:00:00Z'),now).status).toBe('invalid');
 expect(()=>evaluateFreshness(now,now,0)).toThrow();
});
