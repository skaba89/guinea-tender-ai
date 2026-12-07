/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {formatGuineanFranc} from './gnf-format';
test('GNF preserves integer amounts and rejects unsafe fractional values',()=>{
 expect(formatGuineanFranc(1250000).replace(/\s/gu,'')).toBe('1250000GNF');
 for(const n of [-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])expect(()=>formatGuineanFranc(n)).toThrow();
});
