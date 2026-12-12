// Sentence-level check shared by the memoir editor: a sentence is covered when it is
// quoted word for word from one of the section's citations. Anything else is an
// unverified claim, shown as such until a person accepts it.

// A title quoted from a source may be marked as a title in the memoir.
const normalize = (value: string) => value.replace(/^ {0,3}#{1,6}[ \t]+/u, '').normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/[.!?…;:]+$/u, '').trim();

const headingLine = /^ {0,3}#{1,6}[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/u;
const outlineNumber = /^(?:\d{1,2}\.)*\d{1,2}[.)]\s+/u;
const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
// Words that make a title say something about the company, compared without accents.
const claimWords = new RegExp(`(?<![a-z])(?:${[
  // quantities and dates
  'deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cents?|mille|millions?|milliards?|dizaines?|douzaines?|centaines?|milliers?',
  'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre',
  'gnf|fcfa|francs?|euros?|dollars?|pour ?cent',
  // certifications and qualities
  'iso|certifi[a-z]*|agree[a-z]*|agrements?|accredit[a-z]*|homolog[a-z]*|labels?|labellis[a-z]*|qualifie[a-z]*|normes?|conformes?|garanti[a-z]*|prouve[a-z]*|eprouve[a-z]*|reconnu[a-z]*|experimente[a-z]*|specialis[a-z]*|experts?|leaders?|meilleur[a-z]*|seule?s?|uniques?|numero|premiere?s?(?! (?:etape|phase|partie))',
  // a verb turns the title into a sentence
  'nous|avons|sommes|est|sont|ont|etait|sera|seront|dispos(?:e|ons|ent)|possed[a-z]*|livree?s?|realisee?s?|executee?s?|acheve[a-z]*|reussi[a-z]*|obtenu[a-z]*',
].join('|')})(?![a-z])`);

/**
 * A title that only announces a subject, such as "## Étapes", needs no source. The test is
 * strict on purpose: a digit, a name, a quality, a verb or a long text keeps the title among
 * the claims, because a title would otherwise be a way around the check.
 */
export function isPlainHeading(line: string) {
  const title = headingLine.exec(line)?.[1].replace(outlineNumber, '').trim();
  return title !== undefined && title.length <= 80 && title.split(/\s+/u).length <= 10
    && !/[\p{N}\p{Sc}%.:;!?…=]/u.test(title)
    // A capital after the first letter: a person, a place, a client or an acronym.
    && !/(?<!^)\p{Lu}/u.test(title)
    && !/(?<!\p{L})a(?!\p{L})/iu.test(title) && !claimWords.test(fold(title));
}

function sentences(text: string) {
  return text.replace(/\r\n/g, '\n').split(/\n+/)
    .map(line => line.replace(/^\s*(?:[-*•]|\d+[.)])\s+/u, ''))
    .flatMap(line => line.split(/(?<=[.!?…])\s+/))
    .map(part => part.trim())
    .filter(Boolean);
}

export function unverifiedSentences(body: string, quotes: readonly string[]) {
  const covered = new Set(quotes.flatMap(quote => [quote, ...sentences(quote)]).map(normalize).filter(Boolean));
  const seen = new Set<string>();
  const result: string[] = [];
  const text = body.replace(/\r\n/g, '\n').split('\n').filter(line => !isPlainHeading(line)).join('\n');
  for (const sentence of sentences(text)) {
    const key = normalize(sentence);
    // Same test as on the stored list, so that what is checked is always what is shown.
    if (!key || isPlainHeading(sentence) || covered.has(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(sentence);
  }
  return result;
}
