/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { tenderObservationSchema, observationKey } from './tender-observation';
const fixture={sourceId:'demo',externalReference:'A1',title:'Test',issuer:'Demo',sourceUrl:'https://example.com/a',country:'GN',fetchedAt:'2026-01-01T10:00:00Z',publishedAt:null,deadlineAt:null,status:'unknown',provenance:'demo'};
test('unknown dates remain unknown',()=>{const v=tenderObservationSchema.parse(fixture);expect(v.publishedAt).toBeNull();expect(v.deadlineAt).toBeNull()});
test('rejects invalid URLs and reversed dates',()=>{expect(tenderObservationSchema.safeParse({...fixture,sourceUrl:'file:///etc/passwd'}).success).toBe(false);expect(tenderObservationSchema.safeParse({...fixture,publishedAt:'2026-02-01T00:00:00Z',deadlineAt:'2026-01-01T00:00:00Z'}).success).toBe(false)});
test('identity distinguishes sources',()=>{const v=tenderObservationSchema.parse(fixture);expect(observationKey(v)).toBe(observationKey({...v,title:'Amended'}));expect(observationKey(v)).not.toBe(observationKey({...v,sourceId:'other'}))});
