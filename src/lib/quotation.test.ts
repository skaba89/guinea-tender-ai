/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { calculateQuotation } from './quotation';
const line={id:'L1',quantity:2,unitPriceMinor:100,unitCostMinor:80};
test('computes totals and margin in minor units',()=>expect(calculateQuotation('GNF',[line])).toEqual({currency:'GNF',revenueMinor:200,costMinor:160,marginMinor:40,marginPercent:20}));
test('loss and zero revenue remain explicit',()=>{expect(calculateQuotation('GNF',[{...line,unitPriceMinor:50}]).marginMinor).toBe(-60);expect(calculateQuotation('GNF',[{...line,unitPriceMinor:0}]).marginPercent).toBeNull()});
test('rejects duplicate IDs, fractional quantity and overflow',()=>{expect(()=>calculateQuotation('GNF',[line,line])).toThrow();expect(()=>calculateQuotation('GNF',[{...line,quantity:1.5}])).toThrow();expect(()=>calculateQuotation('GNF',[{...line,unitPriceMinor:Number.MAX_SAFE_INTEGER}])).toThrow()});
