/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {validateCollectionResults} from './collection-result-contract';
test('rejects empty, duplicate, foreign and unsupported success records',()=>{
 const good={sourceId:'a',status:'collected',attempts:1,sha256:'a'.repeat(64),fetchedAt:'2026-12-06T00:00:00Z'};
 expect(()=>validateCollectionResults(['a'],[good])).not.toThrow();
 expect(()=>validateCollectionResults(['a'],[])).toThrow();
 expect(()=>validateCollectionResults(['a','b'],[good,good])).toThrow();
 expect(()=>validateCollectionResults(['b'],[good])).toThrow();
 expect(()=>validateCollectionResults(['a'],[{...good,sha256:undefined}])).toThrow();
});
