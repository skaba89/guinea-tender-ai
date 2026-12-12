import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { ProductionError } from './produce';

// The PDF engine lives in its own container: no network, read-only system, bounded memory
// (scripts/render-service.py). This process and that one share one private directory and
// nothing else, so neither needs the Docker socket nor an open port.
//   in/<id>.html   written here under a temporary name, then renamed
//   out/<id>.pdf   or out/<id>.err, published the same way by the engine
//   out/alive      touched by the engine at every turn

const MAX_PDF_BYTES = 30 * 1024 * 1024;
const pause = (milliseconds: number) => new Promise(resolve => setTimeout(resolve, milliseconds));

async function readOutput(path: string, limit: number) {
  // The engine handles text typed by users: its output is read as data, never through a link.
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (!file) return null;
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > limit) throw new ProductionError('render_failed');
    return await file.readFile();
  } finally { await file.close(); }
}

export function createRenderer(root: string, options: { timeoutMs?: number; silenceMs?: number } = {}) {
  if (!isAbsolute(root)) throw Error('Absolute render directory required');
  const { timeoutMs = 120_000, silenceMs = 90_000 } = options;
  return async function renderPdf(html: string): Promise<Buffer> {
    const id = randomUUID(), source = join(root, 'in', `${id}.html`), pdf = join(root, 'out', `${id}.pdf`), failure = join(root, 'out', `${id}.err`);
    const alive = async () => Date.now() - ((await stat(join(root, 'out', 'alive')).catch(() => null))?.mtimeMs ?? 0) < silenceMs;
    if (!await alive()) throw new ProductionError('renderer_unavailable');
    try {
      await writeFile(`${source}.tmp`, html, { mode: 0o600, flag: 'wx' });
      await rename(`${source}.tmp`, source);
      for (const deadline = Date.now() + timeoutMs; Date.now() < deadline; await pause(150)) {
        const bytes = await readOutput(pdf, MAX_PDF_BYTES);
        if (bytes) {
          // Complete from its first line to its last: a cut file is a failure, never a document.
          if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-' || !bytes.subarray(-1024).includes('%%EOF')) throw new ProductionError('render_failed');
          return bytes;
        }
        const reason = (await readOutput(failure, 1000))?.toString() ?? null;
        if (reason !== null) throw new ProductionError(['render_timeout', 'render_too_large'].includes(reason.trim()) ? reason.trim() : 'render_failed');
        if (!await alive()) throw new ProductionError('renderer_unavailable');
      }
      throw new ProductionError('render_timeout');
    } finally { for (const path of [source, `${source}.tmp`, pdf, failure]) await unlink(path).catch(() => undefined); }
  };
}
