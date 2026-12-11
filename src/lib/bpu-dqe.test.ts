/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {buildBpuDqe} from './bpu-dqe';
test('public price schedule preserves units and reconciles totals without internal costs',()=>{
 const rows=[{id:'A',designation:'Installation',unit:'forfait',quantity:2,unitPriceMinor:125000},{id:'B',designation:'Maintenance',unit:'mois',quantity:3,unitPriceMinor:50000}];
 const result=buildBpuDqe(rows);expect(result.totalMinor).toBe(400000);expect(result.lines.map(l=>l.totalMinor)).toEqual([250000,150000]);expect(result.lines[1].unit).toBe('mois');expect(result.submissionAuthorized).toBe(false);expect(()=>buildBpuDqe([{...rows[0],unitCostMinor:1}])).toThrow();expect(()=>buildBpuDqe([rows[0],rows[0]])).toThrow();
});
