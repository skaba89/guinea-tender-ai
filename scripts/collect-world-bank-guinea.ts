import { collectWorldBankGuinea } from '../src/lib/world-bank-notices';

// One authorized World Bank read. Prints a summary only. Does not write a database.
const collected = await collectWorldBankGuinea();
const byStatus: Record<string, number> = {};
const byCountry: Record<string, number> = {};
for (const record of collected.records) {
  byStatus[record.status] = (byStatus[record.status] ?? 0) + 1;
  byCountry[record.country] = (byCountry[record.country] ?? 0) + 1;
}
const guinea = collected.records.filter(record => record.country === 'GN').slice(0, 8).map(record => ({
  id: record.externalReference,
  status: record.status,
  title: record.title.slice(0, 160),
  sourceUrl: record.sourceUrl,
}));
console.log(JSON.stringify({
  publisher: 'world-bank',
  url: 'fixed-guinea-search',
  synthetic: collected.synthetic,
  fetchedAt: collected.records[0]?.fetchedAt ?? null,
  kept: collected.records.length,
  skipped: collected.skipped,
  byStatus,
  byCountry,
  guineaSample: guinea,
}, null, 2));
