/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { rankOpportunities } from './opportunity-ranking';
import type { TenderObservation } from './tender-observation';
const profile={legalName:'Demo',country:'GN',sectors:['data cloud'],skills:['architecture sécurité'],operatingCountries:['GN'],references:[]};
const base:TenderObservation={sourceId:'official',externalReference:'R1',title:'Data cloud architecture sécurité',issuer:'Demo',sourceUrl:'https://example.invalid/a',country:'GN',fetchedAt:'2026-12-06T00:00:00Z',publishedAt:null,deadlineAt:'2026-12-30T00:00:00Z',status:'open',provenance:'verified_source'};
const now=new Date('2026-12-06T00:00:00Z');
test('prioritizes relevant domain and geography without declaring eligibility',()=>{const r=rankOpportunities(profile,[base,{...base,externalReference:'R2',title:'Travaux routiers'}],now);expect(r[0].score).toBe(100);expect(r[0].priority).toBe('HIGH');expect(r[0].eligibility).toBe('unknown')});
test('recalculates time and does not recommend demo or expired notices',()=>{expect(rankOpportunities(profile,[base],new Date('2027-01-01'))[0].priority).toBe('REVIEW');expect(rankOpportunities(profile,[{...base,provenance:'demo'}],now)[0].priority).toBe('REVIEW');expect(rankOpportunities(profile,[{...base,deadlineAt:null}],now)[0].priority).toBe('REVIEW')});
