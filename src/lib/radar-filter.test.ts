/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {filterRadar} from './radar-filter';
test('accent-insensitive search combines source and priority filters',()=>{
 const items=[{title:'Équipements scolaires',sourceId:'a',externalReference:'R1',priority:'HIGH',score:90},{title:'Équipements industriels',sourceId:'b',externalReference:'R2',priority:'LOW',score:30}];
 expect(filterRadar(items,'equipements','HIGH','a')).toEqual([items[0]]);
 expect(filterRadar(items,'scolaires','all','b')).toEqual([]);
});
