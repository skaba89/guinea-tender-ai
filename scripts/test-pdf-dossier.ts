// Produces the complete dossier with the real PDF engine: bun scripts/test-pdf-dossier.ts <target.zip> [draft]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { produce } from '../src/lib/document-factory/produce';
import { dossierFixture, pieceBytes } from './dossier-fixture';

const [target, mode] = process.argv.slice(2);
if (!target) throw Error('Output path required');
const directory = mkdtempSync(join(tmpdir(), 't360-dossier-'));
let count = 0;
try {
  const { bytes, name } = await produce('dossier_zip', dossierFixture(mode !== 'draft'), {
    openPiece: async () => pieceBytes, progress: async () => undefined,
    renderPdf: async html => {
      const source = join(directory, `${count += 1}.html`), pdf = join(directory, `${count}.pdf`);
      writeFileSync(source, html);
      execFileSync('python3', [join(import.meta.dir, 'render-proposal-pdf.py'), source, pdf], { timeout: 90_000 });
      return readFileSync(pdf);
    },
  });
  writeFileSync(target, bytes, { flag: 'wx' });
  console.log(name);
} finally { rmSync(directory, { recursive: true, force: true }); }
