/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { calculateTaxSchedule } from './quotation-tax';
const lines=[{id:'L1',quantity:1,unitPriceMinor:105,unitCostMinor:50}];
test('applies explicit tax with integer half-up rounding',()=>{const r=calculateTaxSchedule('GNF',lines,[{id:'T1',rateBasisPoints:1000}]);expect(r.netMinor).toBe(105);expect(r.taxMinor).toBe(11);expect(r.grossMinor).toBe(116)});
test('rejects duplicate rates and overflowing totals',()=>{expect(()=>calculateTaxSchedule('GNF',lines,[{id:'T',rateBasisPoints:1000},{id:'T',rateBasisPoints:1000}])).toThrow();expect(()=>calculateTaxSchedule('GNF',[{...lines[0],unitPriceMinor:Number.MAX_SAFE_INTEGER}],[{id:'T',rateBasisPoints:10000}])).toThrow()});

test('calculates independent taxes on combined net amount',()=>{const r=calculateTaxSchedule('GNF',[...lines,{id:'L2',quantity:2,unitPriceMinor:100,unitCostMinor:30}],[{id:'T1',rateBasisPoints:1000},{id:'T2',rateBasisPoints:500}]);expect(r.netMinor).toBe(305);expect(r.taxMinor).toBe(46);expect(r.grossMinor).toBe(351);});
