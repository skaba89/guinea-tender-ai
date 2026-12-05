/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { scoreOpportunity, weights, type Criterion, type Assessment } from './scoring';
const full = (value:number) => Object.fromEntries(Object.keys(weights).map(k=>[k,{value,evidence:'fixture'}])) as Record<Criterion,Assessment>;
test('weights sum to 100',()=>expect(Object.values(weights).reduce((a,b)=>a+b,0)).toBe(100));
test('decisions at boundaries',()=>{for(const [v,d] of [[85,'GO'],[75,'CONDITIONAL_GO'],[65,'REVIEW'],[64,'NO_GO']] as const) expect(scoreOpportunity(full(v),'eligible').decision).toBe(d)});
test('mandatory failure overrides perfect score',()=>expect(scoreOpportunity(full(100),'ineligible').decision).toBe('NO_GO'));
test('missing evidence cannot produce GO',()=>{expect(scoreOpportunity({},'eligible').decision).toBe('REVIEW'); expect(scoreOpportunity(full(100),'unknown').decision).toBe('REVIEW')});
test('rejects invalid numbers and blank evidence',()=>{for(const v of [-1,101,NaN,Infinity]) expect(()=>scoreOpportunity(full(v),'eligible')).toThrow();expect(()=>scoreOpportunity({domain:{value:90,evidence:' '}},'eligible')).toThrow()});
