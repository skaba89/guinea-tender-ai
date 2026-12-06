/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { inflateRawSync } from 'node:zlib';
import { buildDraftPackage } from './draft-package';
test('ZIP contains document and mandatory review manifest',()=>{const zip=buildDraftPackage([{name:'offer.csv',content:Buffer.from('test')}]);let p=0;const entries=new Map<string,string>();while(zip.readUInt32LE(p)===0x04034b50){const size=zip.readUInt32LE(p+18),n=zip.readUInt16LE(p+26),name=zip.subarray(p+30,p+30+n).toString();entries.set(name,inflateRawSync(zip.subarray(p+30+n,p+30+n+size)).toString());p+=30+n+size}expect(entries.get('offer.csv')).toBe('test');expect(JSON.parse(entries.get('manifest.json')!).submissionAuthorized).toBe(false);expect(zip.readUInt32LE(zip.length-22)).toBe(0x06054b50)});
test('rejects unsafe and duplicate filenames',()=>{for(const name of ['../secret','/root','manifest.json','Manifest.json','MANIFEST.JSON'])expect(()=>buildDraftPackage([{name,content:Buffer.from('x')}])).toThrow();expect(()=>buildDraftPackage([{name:'a.csv',content:Buffer.alloc(0)},{name:'A.csv',content:Buffer.alloc(0)}])).toThrow()});
