/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { passageBatches, readSelection, ruleReading, ruleSection, selectionPrompt } from './dao-passages';

const flat = (value: string) => value.replace(/\s+/gu, ' ').trim();

test('passages are verbatim, rejoin lines cut by the page and split the items of a list', () => {
  const text = 'Le soumissionnaire doit fournir une attestation fiscale\nen cours de validité. Le délai est de 30 jours.\n- Registre du commerce\n- Attestation CNSS\n\n12\n';
  const passages = passageBatches([{ page: 4, part: 0, text }]).flat();
  expect(passages.map(item => item.text)).toEqual([
    'Le soumissionnaire doit fournir une attestation fiscale en cours de validité.', 'Le délai est de 30 jours.', '- Registre du commerce', '- Attestation CNSS',
  ]);
  for (const passage of passages) expect(flat(text)).toContain(passage.text);
});

test('a long document is cut in bounded batches and a new file only appends batches', () => {
  const page = (number: number, part: number) => ({ page: number, part, text: Array.from({ length: 30 }, (_, index) => `- Exigence ${index} de la page ${number} : ${'mot '.repeat(20)}`).join('\n') });
  const first = passageBatches([page(1, 0), page(2, 0)]);
  expect(first.length).toBeGreaterThan(1);
  for (const batch of first) {
    expect(batch.length).toBeLessThanOrEqual(40);
    expect(selectionPrompt(batch).length).toBeLessThanOrEqual(6000);
  }
  const both = passageBatches([page(1, 0), page(2, 0), page(3, 1)]);
  expect(both.slice(0, first.length)).toEqual(first);
  for (const part of passageBatches([{ page: 1, part: 0, text: 'a'.repeat(5000) }]).flat()) expect(part.text.length).toBeLessThanOrEqual(700);
});

test('word rules read accents and capitals', () => {
  expect(ruleReading('Les offres DOIVENT être signées.')).toEqual({ found: true, mandatory: 'yes' });
  expect(ruleReading('Le candidat joindra une caution.')).toEqual({ found: true, mandatory: 'yes' });
  expect(ruleReading('Le candidat peut joindre un catalogue.')).toEqual({ found: true, mandatory: 'no' });
  expect(ruleReading('Le projet se situe à Conakry.').found).toBe(false);
  expect([ruleSection('Attestation fiscale'), ruleSection('Bordereau des prix'), ruleSection('Deux camions-bennes')]).toEqual(['administrative', 'financial', 'technical']);
});

test('only numbered lines within the batch are read from the model', () => {
  expect(readSelection('1:A:O\n3 : t : ?', 3)).toEqual(new Map([[0, { section: 'administrative', mandatory: 'yes' }], [2, { section: 'technical', mandatory: 'unknown' }]]));
  expect(readSelection('AUCUNE', 3)).toEqual(new Map());
  for (const answer of ['', 'Voici les exigences du dossier', '9:A:O', '{"requirements":[]}', '1:A:O\nbla\nbla\nbla']) expect(readSelection(answer, 3)).toBeNull();
});
