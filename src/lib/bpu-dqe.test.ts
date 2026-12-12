/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { inflateRawSync } from 'node:zlib';
import { buildBpuDqe, renderPriceSchedule } from './bpu-dqe';

const row = { reference: 'P1', unit: 'forfait', discountBasisPoints: 0 };
const schedule = {
  companyName: 'Synthétique SARL', title: 'Offre pilote', tenderTitle: null, currency: 'GNF', version: 1, issuedOn: '2026-12-12', validated: false, discountBasisPoints: 0, taxes: [],
  lines: [{ ...row, id: 'A', designation: 'Installation', quantity: '2', unitPriceMinor: '125000' }, { ...row, id: 'B', designation: 'Maintenance', unit: 'mois', quantity: '3', unitPriceMinor: '50000' }],
};

/** Every part of the archive, so that nothing can hide outside the visible sheet. */
export function unzip(zip: Buffer, encoding: BufferEncoding = 'utf8') {
  const parts: Record<string, string> = {};
  for (let offset = 0; zip.readUInt32LE(offset) === 0x04034b50;) {
    const nameLength = zip.readUInt16LE(offset + 26), size = zip.readUInt32LE(offset + 18), start = offset + 30 + nameLength;
    parts[zip.subarray(offset + 30, start).toString()] = inflateRawSync(zip.subarray(start, start + size)).toString(encoding);
    offset = start + size;
  }
  return parts;
}

test('public price schedule preserves units, reconciles totals and refuses internal costs', () => {
  const result = buildBpuDqe(schedule);
  expect(result.totals.netMinor).toBe(BigInt(400000));
  expect(result.totals.lines.map(line => line.netMinor)).toEqual([BigInt(250000), BigInt(150000)]);
  expect(result.lines[1].unit).toBe('mois');
  for (const extra of ['unitCostMinor', 'cost', 'margin']) expect(() => buildBpuDqe({ ...schedule, lines: [{ ...schedule.lines[0], [extra]: '1' }] })).toThrow();
  for (const extra of ['unitCosts', 'internal', 'marginMinor']) expect(() => buildBpuDqe({ ...schedule, [extra]: {} })).toThrow();
  expect(() => buildBpuDqe({ ...schedule, lines: [schedule.lines[0], schedule.lines[0]] })).toThrow();
});

test('text that looks like a formula stays text, and the draft is marked until validation', () => {
  const lines = [{ ...schedule.lines[0], reference: '=1+1', designation: '@SUM(A1) <b>&' }];
  for (const kind of ['bpu', 'dqe'] as const) {
    const xml = unzip(renderPriceSchedule(kind, { ...schedule, lines }))['xl/worksheets/sheet1.xml'];
    expect(xml).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1</t>');
    expect(xml).toContain('@SUM(A1) &lt;b&gt;&amp;');
    expect(xml).not.toMatch(/<f>(=|@|1\+1)/);
    expect(xml).toContain('BROUILLON');
    expect(Object.values(unzip(renderPriceSchedule(kind, { ...schedule, validated: true }))).join()).not.toContain('BROUILLON');
  }
});

test('the BPU holds unit prices in letters and no quantity or total', () => {
  const xml = unzip(renderPriceSchedule('bpu', schedule))['xl/worksheets/sheet1.xml'];
  expect(xml).toContain('cent vingt-cinq mille francs guinéens');
  expect(xml).not.toContain('Quantité');
  expect(xml).not.toContain('250000');
});
