/// <reference types="bun-types" />
import { test, expect } from 'bun:test';
import { buildDossierManifest } from './dossier-manifest';
import { exportDossierChecklist } from './dossier-export';
const base={id:'R1',title:'Attestation',mandatory:true,section:'administrative' as const};
test('exports missing evidence without fabrication',()=>{const csv=exportDossierChecklist(buildDossierManifest([base],true));expect(csv).toContain('"missing"');expect(csv).toContain('"Attestation"')});
test('neutralizes formulas and escapes quotes',()=>{const csv=exportDossierChecklist(buildDossierManifest([{...base,title:' =1+1',evidenceId:'a"b'}],true));expect(csv).toContain('"\' =1+1"');expect(csv).toContain('"a""b"')});
