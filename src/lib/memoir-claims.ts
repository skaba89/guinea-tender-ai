// Sentence-level check shared by the memoir editor: a sentence is covered when it is
// quoted word for word from one of the section's citations. Anything else is an
// unverified claim, shown as such until a person accepts it.

const normalize = (value: string) => value.normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/[.!?…;:]+$/u, '').trim();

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
  for (const sentence of sentences(body)) {
    const key = normalize(sentence);
    if (!key || covered.has(key) || seen.has(key)) continue;
    seen.add(key);
    result.push(sentence);
  }
  return result;
}
