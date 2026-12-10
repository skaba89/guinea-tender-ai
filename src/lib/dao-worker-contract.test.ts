/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {prepareWorkerDao} from './dao-worker-contract';
const sha256='a'.repeat(64),base={sha256,pages:[{page:1,text:'Références requises'}],ocrRequiredPages:[],ocrProcessedPages:[],inventoryComplete:false,requiresHumanReview:true};
test('worker output can be batched only when coverage and hash agree',()=>{expect(prepareWorkerDao(base,sha256).ready).toBe(true);expect(()=>prepareWorkerDao(base,'b'.repeat(64))).toThrow();expect(()=>prepareWorkerDao({...base,pages:[{page:2,text:'x'}]},sha256)).toThrow()});
test('unresolved OCR pages block AI batch preparation',()=>{const result=prepareWorkerDao({...base,pages:[{page:1,text:''}],ocrRequiredPages:[1]},sha256);expect(result.ready).toBe(false);expect(()=>prepareWorkerDao({...base,pages:[{page:1,text:''}]},sha256)).toThrow()});

test('rejects overlapping or out-of-range OCR coverage',()=>{expect(()=>prepareWorkerDao({...base,ocrRequiredPages:[1],ocrProcessedPages:[1]},sha256)).toThrow();expect(()=>prepareWorkerDao({...base,ocrProcessedPages:[2]},sha256)).toThrow();});
