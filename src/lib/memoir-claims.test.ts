/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { isPlainHeading, unverifiedSentences } from './memoir-claims';

test('a title that only announces a subject is not a claim', () => {
  for (const title of ['## Étapes', '# Méthodologie', '###### Moyens humains et matériels', '## 2. Organisation du chantier', '## 2.1. Réponse à vos besoins', '## Première étape', '## Planning détaillé ##', '  ## Contrôle de la qualité']) {
    expect(unverifiedSentences(title, []), title).toEqual([]);
  }
  expect(unverifiedSentences('## Étapes\r\nNous livrons en mai.\n\n## Suivi', [])).toEqual(['Nous livrons en mai.']);
});

test('a title that states something stays among the claims', () => {
  for (const title of [
    '12 ponts livrés', '3 ingénieurs', '2.5 millions de chiffre d’affaires', 'Douze ponts', 'Depuis 2009', 'Livraison en mars', 'Marché de 4 M€', 'Réussite totale : cent pour cent',
    'Entreprise certifiée', 'Certification ISO', 'Certifications', 'Société agréée', 'Équipe qualifiée', 'Leader du pays', 'Première entreprise du pays', 'Notre société est fiable', 'L’équipe a livré', 'Pont de Kaloum', 'Partenaire de Total',
    'Méthode. Nous livrons vite', 'Une équipe toujours disponible pour intervenir partout dans le pays sans aucun délai',
  ]) expect(unverifiedSentences(`## ${title}`, []).length, title).toBeGreaterThan(0);
});

test('only a real Markdown title is set aside, and a quoted title is covered', () => {
  for (const line of ['Étapes', '##Étapes', '####### Étapes', '\\## Étapes']) {
    expect(isPlainHeading(line), line).toBe(false);
    expect(unverifiedSentences(line, []).length, line).toBe(1);
  }
  expect(unverifiedSentences('- ## Étapes\n    ## Suivi\n- ## 12 ponts livrés', [])).toEqual(['## 12 ponts livrés']);
  expect(unverifiedSentences('## 12 ponts livrés', ['Bilan. 12 ponts livrés.'])).toEqual([]);
  expect(unverifiedSentences('## 12 ponts livrés', [])).toEqual(['## 12 ponts livrés']);
});
