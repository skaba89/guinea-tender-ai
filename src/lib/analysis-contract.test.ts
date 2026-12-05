/// <reference types="bun-types" />
import { describe, expect, test } from 'bun:test';
import { parseAnalysis } from './analysis-contract';
const valid = { summary: 'Résumé', score: 85, recommendation: 'À ÉVALUER', keywords: ['IT'] };
describe('analysis contract', () => {
  test('accepts valid score boundaries', () => { for (const score of [0, 1, 100]) expect(parseAnalysis(JSON.stringify({...valid, score}))?.score).toBe(score); });
  test('rejects invalid scores and recommendations', () => { for (const score of [-1, 101, '85', null]) expect(parseAnalysis(JSON.stringify({...valid, score}))).toBeNull(); expect(parseAnalysis(JSON.stringify({...valid, recommendation:'unknown'}))).toBeNull(); });
  test('rejects malformed, missing and extra data', () => { for(const value of ['not json', '{}', 'null', JSON.stringify({...valid, keywords:'IT'}), JSON.stringify({...valid, unexpected:true})]) expect(parseAnalysis(value)).toBeNull(); });
});
