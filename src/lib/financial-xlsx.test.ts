/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {inflateRawSync} from 'node:zlib';
import {renderFinancialXlsx} from './financial-xlsx';
test('native spreadsheet has numeric totals and treats formula-like identifiers as text',()=>{
 const zip=renderFinancialXlsx('GNF',[{id:'=1+1',quantity:2,unitPriceMinor:100,unitCostMinor:73}]);let p=0;const parts=new Map<string,string>();
 while(zip.readUInt32LE(p)===0x04034b50){const n=zip.readUInt16LE(p+26),size=zip.readUInt32LE(p+18);parts.set(zip.subarray(p+30,p+30+n).toString(),inflateRawSync(zip.subarray(p+30+n,p+30+n+size)).toString());p+=30+n+size}
 const xml=parts.get('xl/worksheets/sheet1.xml')!;expect(xml).toContain('<v>200</v>');expect(xml).toContain('=1+1');expect(xml).not.toContain('<f>');expect(xml).not.toContain('<v>73</v>');expect(xml).not.toContain('<v>146</v>');
});
test('rejects amounts beyond Excel precision',()=>{expect(()=>renderFinancialXlsx('GNF',[{id:'A',quantity:1,unitPriceMinor:1000000000000000,unitCostMinor:0}])).toThrow()});

test('GNF worksheet labels distinguish pre-tax monetary totals',()=>{
 const zip=renderFinancialXlsx('GNF',[{id:'L1',quantity:2,unitPriceMinor:1500,unitCostMinor:600}]);let p=0;let xml='';
 while(zip.readUInt32LE(p)===0x04034b50){const n=zip.readUInt16LE(p+26),size=zip.readUInt32LE(p+18);if(zip.subarray(p+30,p+30+n).toString()==='xl/worksheets/sheet1.xml')xml=inflateRawSync(zip.subarray(p+30+n,p+30+n+size)).toString();p+=30+n+size}
 expect(xml).toContain('Prix unitaire HT (GNF)');expect(xml).toContain('TOTAL HT');expect(xml).toContain('<v>3000</v>');expect(xml).not.toContain('<v>600</v>');
});
