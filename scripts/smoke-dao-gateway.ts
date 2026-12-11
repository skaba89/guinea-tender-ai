import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { extractDaoWithGateway, readDaoPdf } from '../src/lib/dao-gateway-ocr';

assert.equal(process.env.ENABLE_DAO_GATEWAY_SMOKE, 'true', 'Explicit synthetic REC opt-in required');
const started=Date.now();
const path = process.argv[2];
assert.ok(path, 'Provide a synthetic two-page scanned DAO PDF');

const body = new FormData();
body.set('companyId', 'recette-synthetique');
body.set('file', new Blob([await readFile(path)], { type: 'application/pdf' }), 'dao-synthetique.pdf');
const { file } = await readDaoPdf(new Request('http://localhost/dao', { method: 'POST', body }));
const result = await extractDaoWithGateway(file);

assert.deepEqual(result.pages.map(({ page }) => page), [1, 2]);
assert.match(result.pages[0]!.text, /attestation fiscale/i);
assert.match(result.pages[1]!.text, /20\/12\/2026/);
assert.deepEqual(result.unresolvedPages, []);
assert.equal(result.inventoryComplete, false);
assert.equal(result.requiresHumanReview, true);
console.log(JSON.stringify({pages:result.pages.length,unresolved:result.unresolvedPages.length,elapsedMs:Date.now()-started,requiresHumanReview:true,productionAuthorized:false}));
