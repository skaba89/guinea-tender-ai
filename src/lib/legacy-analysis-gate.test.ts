/// <reference types="bun-types" />
import {test,expect} from 'bun:test';
import {legacyAnalysisAllowed} from './legacy-analysis-gate';
import {GET,POST} from '../app/api/analyses/route';
import {POST as analyze} from '../app/api/analyse/route';
import {NextRequest} from 'next/server';
test('legacy analysis is explicitly development-only',()=>{expect(legacyAnalysisAllowed({NODE_ENV:'development',ENABLE_LEGACY_ANALYSIS_DEMO:'true'})).toBe(true);expect(legacyAnalysisAllowed({NODE_ENV:'production',ENABLE_LEGACY_ANALYSIS_DEMO:'true'})).toBe(false);expect(legacyAnalysisAllowed({})).toBe(false)});
test('disabled legacy routes reject before database or provider calls',async()=>{const req=()=>new NextRequest('https://example.invalid/api/analyse',{method:'POST',body:'{}'});expect((await GET()).status).toBe(503);expect((await POST(req())).status).toBe(503);expect((await analyze(req())).status).toBe(503)});
