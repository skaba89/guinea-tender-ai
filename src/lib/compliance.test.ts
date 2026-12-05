/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { evaluateCompliance } from './compliance';
const base={id:'R1',mandatory:true,status:'met' as const,evidenceId:'E1'};
test('mandatory verified evidence passes',()=>expect(evaluateCompliance([base]).eligibility).toBe('eligible'));
test('missing evidence or requirements stays unknown',()=>{expect(evaluateCompliance([]).eligibility).toBe('unknown');expect(evaluateCompliance([{...base,evidenceId:undefined}]).eligibility).toBe('unknown')});
test('mandatory failure blocks',()=>expect(evaluateCompliance([{...base,status:'unmet'}]).eligibility).toBe('ineligible'));
test('duplicate requirement IDs are rejected',()=>expect(()=>evaluateCompliance([base,base])).toThrow());
