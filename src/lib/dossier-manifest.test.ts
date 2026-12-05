/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { buildDossierManifest } from './dossier-manifest';
const req={id:'A1',title:'Attestation',mandatory:true,section:'administrative' as const};
test('missing mandatory document blocks review readiness',()=>expect(buildDossierManifest([req],true).missingMandatory).toEqual(['A1']));
test('evidence links allow human review but never submission',()=>{const v=buildDossierManifest([{...req,evidenceId:'E1'}],true);expect(v.readyForHumanReview).toBe(true);expect(v.submissionAuthorized).toBe(false)});
test('empty or incomplete inventories are not ready',()=>{expect(buildDossierManifest([],true).readyForHumanReview).toBe(false);expect(buildDossierManifest([{...req,evidenceId:'E1'}],false).readyForHumanReview).toBe(false)});
test('duplicate requirements rejected',()=>expect(()=>buildDossierManifest([req,req],true)).toThrow());
