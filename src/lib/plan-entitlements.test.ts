/// <reference types="bun-types" />
import { test,expect } from 'bun:test';
import { checkEntitlement } from './plan-entitlements';
const s={plan:'starter',status:'active',validUntil:'2027-01-01T00:00:00Z'},u={members:1,monthlyAiRuns:29,monthlyExports:0},now=new Date('2026-12-06');
test('allows active subscription below quota and blocks exhausted quota',()=>{expect(checkEntitlement(s,u,'monthlyAiRuns',now).allowed).toBe(true);expect(checkEntitlement(s,{...u,monthlyAiRuns:30},'monthlyAiRuns',now).allowed).toBe(false)});
test('blocks suspended or expired subscriptions',()=>{expect(checkEntitlement({...s,status:'suspended'},u,'members',now).allowed).toBe(false);expect(checkEntitlement(s,u,'members',new Date('2027-01-01')).allowed).toBe(false)});

test('trial expires at exact cutoff and over-limit usage remains blocked',()=>{expect(checkEntitlement({...s,status:'trial'},u,'members',new Date(s.validUntil)).allowed).toBe(false);const result=checkEntitlement(s,{...u,monthlyExports:11},'monthlyExports',now);expect(result.remaining).toBe(0);expect(result.allowed).toBe(false);});
