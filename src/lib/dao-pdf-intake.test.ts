/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {inspectDaoPdf} from './dao-pdf-intake';
const stream=(s:string)=>new ReadableStream<Uint8Array>({start(c){c.enqueue(new TextEncoder().encode(s));c.close()}});
test('bounded intake rejects non-PDF and oversized input',async()=>{
 expect((await inspectDaoPdf(stream('%PDF-1.7'))).sha256).toMatch(/^[a-f0-9]{64}$/);
 await expect(inspectDaoPdf(stream('not a PDF'))).rejects.toThrow();
 await expect(inspectDaoPdf(stream('%PDF-1.7'),5)).rejects.toThrow();
});
