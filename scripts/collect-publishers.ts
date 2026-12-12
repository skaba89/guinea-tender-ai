// Scheduled collection of public notices (deploy/systemd/tender360-collector.timer).
// Runs with the worker database role. See docs/COLLECTION_WORKER.md.
//   ENABLE_PUBLISHER_COLLECTION=true APPROVED_PUBLISHER_SOURCES=world-bank WORKER_DATABASE_URL=... \
//     bun scripts/collect-publishers.ts [--resume]
import { PrismaClient } from '@prisma/client';
import { runAuditedCollection, unitsToResume } from '../src/lib/collection-audit';
import { collectUnit } from '../src/lib/opportunity-collection';
import { isPublisherSource, publisherSources } from '../src/lib/source-registry';
import { collectedCountries } from '../src/lib/world-bank-notices';

const list = (value: string | undefined) => (value ?? '').split(',').map(item => item.trim()).filter(Boolean);

async function main() {
  if (process.env.ENABLE_PUBLISHER_COLLECTION !== 'true') throw new Error('collection disabled (ENABLE_PUBLISHER_COLLECTION)');
  const sources = list(process.env.APPROVED_PUBLISHER_SOURCES);
  if (sources.length === 0) throw new Error('APPROVED_PUBLISHER_SOURCES is empty');
  for (const source of sources) {
    if (!isPublisherSource(source) || !publisherSources[source].authorized) throw new Error(`source not authorized: ${source.slice(0, 40)}`);
  }
  const countries = process.env.COLLECTION_COUNTRIES ? list(process.env.COLLECTION_COUNTRIES) : Object.keys(collectedCountries);
  if (countries.length === 0 || countries.some(country => !Object.hasOwn(collectedCountries, country))) throw new Error(`COLLECTION_COUNTRIES accepts ${Object.keys(collectedCountries).join(', ')}`);

  const db = new PrismaClient({ datasourceUrl: process.env.WORKER_DATABASE_URL ?? process.env.DATABASE_URL });
  try {
    let units = sources.flatMap(source => countries.map(country => `${source}:${country}`));
    if (process.argv.includes('--resume')) {
      units = await unitsToResume(db);
      if (units.length === 0) { console.log(JSON.stringify({ status: 'nothing_to_resume' })); return; }
    }
    const result = await runAuditedCollection(db, units, unit => collectUnit(db, unit));
    console.log(JSON.stringify(result));
    // A busy lease is a skipped execution, not a failure.
    if (result.status === 'partial' || result.status === 'failed') process.exitCode = 1;
  } finally { await db.$disconnect(); }
}

main().catch(error => {
  // Prisma messages can contain the connection string: only our own messages are printed.
  const known = error instanceof Error && error.constructor === Error;
  console.error(`Publisher collection unavailable: ${known ? error.message : 'internal error'}`);
  process.exitCode = 1;
});
