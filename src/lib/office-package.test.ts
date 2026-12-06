/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {inflateRawSync} from 'node:zlib';
import {xmlText,packageOfficeParts} from './office-package';
test('packages nested OOXML parts as real compressed ZIP entries',()=>{const zip=packageOfficeParts({'[Content_Types].xml':'<Types/>','word/document.xml':'<doc/>'});let p=0;const actual=new Map<string,string>();while(zip.readUInt32LE(p)===0x04034b50){const n=zip.readUInt16LE(p+26),size=zip.readUInt32LE(p+18);actual.set(zip.subarray(p+30,p+30+n).toString(),inflateRawSync(zip.subarray(p+30+n,p+30+n+size)).toString());p+=30+n+size}expect(actual.get('word/document.xml')).toBe('<doc/>');expect(zip.readUInt32LE(zip.length-22)).toBe(0x06054b50)});
test('escapes XML and rejects unsafe paths',()=>{expect(xmlText('<a>&"')).toBe('&lt;a&gt;&amp;&quot;');expect(()=>packageOfficeParts({'../secret':'x'})).toThrow()});
