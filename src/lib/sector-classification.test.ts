/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { validateSectorClassification } from './sector-classification';
test('accepts traceable sector labels',()=>{const r=validateSectorClassification(JSON.stringify({sectors:[{sector:'technology',quote:'plateforme informatique'}]}),'Acquisition d’une plateforme informatique');expect(r.sectors[0].sector).toBe('technology');expect(r.eligibility).toBe('unknown')});
test('rejects invented quotations and duplicate sectors',()=>{const item={sector:'mining',quote:'mine'};expect(()=>validateSectorClassification(JSON.stringify({sectors:[item]}),'école')).toThrow();expect(()=>validateSectorClassification(JSON.stringify({sectors:[item,item]}),'mine')).toThrow()});
