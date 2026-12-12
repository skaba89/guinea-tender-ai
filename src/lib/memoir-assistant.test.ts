/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { MAX_PROMPT } from './dsig-gateway';
import { memoirPrompt, readProposal } from './memoir-assistant';
import { unverifiedSentences } from './memoir-claims';

const sources = [
  { contentId: 'c1', title: 'Pont', text: 'Pont livré en 2019. Réception sans réserve.' },
  { contentId: 'c2', title: 'Équipe', text: 'Deux ingénieurs en génie civil.' },
];

test('passages are copied from approved texts; only the opening sentence lacks a source', () => {
  const { passages } = memoirPrompt('Références', ['Deux marchés similaires'], sources);
  const proposal = readProposal('PHRASE: Notre entreprise présente son expérience.\nPASSAGES: 3, 1, 1, 99', passages);
  expect(proposal?.body).toBe('Notre entreprise présente son expérience.\n\nDeux ingénieurs en génie civil.\n\nPont livré en 2019.');
  expect(proposal?.citations.map(item => item.contentId)).toEqual(['c2', 'c1']);
  expect(unverifiedSentences(proposal?.body ?? '', proposal?.citations.map(item => item.quote) ?? [])).toEqual(['Notre entreprise présente son expérience.']);
});

test('an unusable answer gives no text', () => {
  const { passages } = memoirPrompt('Références', [], sources);
  for (const answer of ['', 'PASSAGES: 99', 'Nous avons livré dix ponts.', 'PHRASE: Bonjour à toutes et à tous.']) expect(readProposal(answer, passages)).toBeNull();
});

test('the request stays within the Gateway limit and says when sources were left out', () => {
  const long = memoirPrompt('Méthodologie', Array(20).fill('e'.repeat(500)), [{ contentId: 'c', title: 'Long', text: Array(200).fill('Une étape de travail assez longue pour remplir la limite.').join(' ') }]);
  expect(long.prompt.length).toBeLessThanOrEqual(MAX_PROMPT);
  expect(long.omitted).toBe(true);
  expect(memoirPrompt('Références', [], sources).omitted).toBe(false);
});
