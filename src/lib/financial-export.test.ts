/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { exportFinancialOffer } from './financial-export';
test('exports price schedule without exposing internal costs',()=>{const csv=exportFinancialOffer('GNF',[{id:'L1',quantity:2,unitPriceMinor:100,unitCostMinor:73}]);expect(csv).toContain('"TOTAL";"GNF";"";"";"200"');expect(csv).not.toContain('73');expect(csv).not.toContain('146')});
test('neutralizes spreadsheet formula identifiers',()=>expect(exportFinancialOffer('GNF',[{id:'=1+1',quantity:1,unitPriceMinor:1,unitCostMinor:0}])).toContain('"\'=1+1"'));
