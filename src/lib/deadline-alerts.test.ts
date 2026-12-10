/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {previewDeadlineAlerts} from './deadline-alerts';
test('only open verified future deadlines inside horizon are returned',()=>{
 const now=new Date('2026-12-07T00:00:00Z'),o={sourceId:'fixture',externalReference:'R1',title:'Technology',issuer:'Fixture',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:now.toISOString(),publishedAt:null,deadlineAt:'2026-12-08T00:00:00Z',status:'open',provenance:'verified_source'};
 const result=previewDeadlineAlerts([{id:'a',observation:o},{id:'b',observation:{...o,status:'cancelled'}},{id:'c',observation:{...o,provenance:'demo'}},{id:'d',observation:{...o,deadlineAt:now.toISOString()}}],now);
 expect(result.alerts.map(x=>x.observationId)).toEqual(['a']);expect(result.alerts[0].remainingHours).toBe(24);expect(result.deliveryAuthorized).toBe(false);
});

test('rejects invalid alert horizon',()=>{const now=new Date('2026-12-10T00:00:00Z');expect(()=>previewDeadlineAlerts([],now,0)).toThrow();expect(()=>previewDeadlineAlerts([],now,31)).toThrow();expect(previewDeadlineAlerts([],now).deliveryAuthorized).toBe(false);});

test('repeated equivalent notices yield one alert key',()=>{const now=new Date('2026-12-10T00:00:00Z'),o={sourceId:'fixture',externalReference:'R1',title:'Technology',issuer:'Fixture',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:now.toISOString(),publishedAt:null,deadlineAt:'2026-12-11T00:00:00Z',status:'open',provenance:'verified_source'};const r=previewDeadlineAlerts([{id:'a',observation:o},{id:'b',observation:o}],now);expect(r.alerts.length).toBe(1);expect(r.deliveryAuthorized).toBe(false);});
