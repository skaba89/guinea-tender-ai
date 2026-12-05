/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { assessBid } from './bid-assessment';
import { weights, type Criterion, type Assessment } from './scoring';
const criteria = Object.fromEntries(Object.keys(weights).map(k=>[k,{value:100,evidence:'fixture'}])) as Record<Criterion,Assessment>;
const met = {id:'R1',mandatory:true,status:'met' as const,evidenceId:'E1'};
test('complete compliant assessment reaches GO',()=>expect(assessBid({criteria,requirements:[met],requirementInventoryComplete:true}).decision).toBe('GO'));
test('incomplete requirement inventory prevents GO',()=>expect(assessBid({criteria,requirements:[met],requirementInventoryComplete:false}).decision).toBe('REVIEW'));
test('mandatory failure overrides score and incomplete inventory',()=>expect(assessBid({criteria,requirements:[{...met,status:'unmet'}],requirementInventoryComplete:false}).decision).toBe('NO_GO'));
test('no mandatory evidence means review',()=>expect(assessBid({criteria,requirements:[],requirementInventoryComplete:true}).decision).toBe('REVIEW'));
