/// <reference types="bun-types" />
import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dossierFixture, pieceBytes } from '../../../scripts/dossier-fixture';
import { unzip } from '../bpu-dqe.test';
import { complianceDocument, complianceWorkbook, letterDocument, memoirDocument, offerDocument, pointsToCheck } from './documents';
import { renderDocx } from './docx';
import { renderHtml } from './html';
import { factoryInputSchema } from './input';
import { jobErrors } from './kinds';
import { readBody } from './model';
import { produce, type Tools } from './produce';
import { correctionPath, remarks, requirementTotals } from './remarks';
import { createRenderer } from './renderer';

const tools: Tools = { openPiece: async () => pieceBytes, progress: async () => undefined, renderPdf: async html => Buffer.from(`%PDF-${html}`) };
const hostile = '<script>alert(1)</script> & "x" </w:t>';

test('the memoir keeps the text word for word, in Word and in HTML, without letting it become markup', () => {
  const input = dossierFixture(false);
  input.sections[0].title = hostile; input.sections[0].body = `Avant ${hostile} après\n- ${hostile}`; input.tender.issuer = hostile;
  input.company.legalName = '"; } body { display: none } </style>';
  const xml = unzip(renderDocx(memoirDocument(input)))['word/document.xml'], html = renderHtml(memoirDocument(input));
  expect(xml).toContain('Avant &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;x&quot; &lt;/w:t&gt; après');
  expect(html).not.toContain('<script');
  // The company name is also printed by the style sheet, in the page margins.
  expect(html.split('</style>')).toHaveLength(2);
  expect(html).toContain('content: "\\22 ; } body');
});

test('light formatting is recognised, everything else stays a paragraph', () => {
  expect(readBody('# T\n\nUn\ndeux\n\n- a\n- b\n\n1. x\n2) y\n\n| A | B |\n|---|---|\n| 1 |')).toEqual([
    { type: 'heading', level: 2, text: 'T' }, { type: 'paragraph', text: 'Un deux' }, { type: 'list', ordered: false, items: ['a', 'b'] }, { type: 'list', ordered: true, items: ['x', 'y'] },
    { type: 'table', columns: [{ label: 'A', width: 50 }, { label: 'B', width: 50 }], rows: [['1', '']] },
  ]);
  expect(readBody('-5 degrés | 2026. Année')).toEqual([{ type: 'paragraph', text: '-5 degrés | 2026. Année' }]);
});

test('a document is final only when the bid is approved and the piece itself is complete', () => {
  const final = dossierFixture(true);
  for (const build of [memoirDocument, letterDocument, offerDocument]) expect(build(final).draft).toBeNull();
  const unapproved = { ...final, bid: { ...final.bid, approvedVersion: null } };
  for (const build of [memoirDocument, letterDocument, offerDocument]) expect(build(unapproved).draft).toContain('candidature non approuvée');
  expect(memoirDocument({ ...final, sections: [{ ...final.sections[0], validated: false }] }).draft).toContain('1 section non validée');
  expect(memoirDocument({ ...unapproved, missingSections: ['Planning'] }).draft).toContain('1 section à rédiger');
  // The reviewer approved the bid without this section: the buyer's copy does not mention it, the control sheet does.
  expect(JSON.stringify(memoirDocument({ ...final, missingSections: ['Planning'] }))).not.toContain('rédiger');
  expect(pointsToCheck({ ...final, missingSections: ['Planning'] }).join()).toContain('« Planning » absente');
  expect(offerDocument({ ...final, schedule: { ...final.schedule!, validated: false } }).draft).toContain('offre financière non validée');
  expect(letterDocument({ ...final, letter: { ...final.letter, signatoryName: '' } }).draft).toContain('nom du signataire');
  expect(JSON.stringify(letterDocument(dossierFixture(false)).blocks)).toContain('[nom à compléter]');
});

test('the letter states the amounts of the offer and commits to nothing that was not entered', () => {
  const text = JSON.stringify(letterDocument(dossierFixture(true)).blocks).replace(/[\u00a0\u202f]/g, ' ');
  expect(text).toContain('**109 428 127 GNF** (cent neuf millions quatre cent vingt-huit mille cent vingt-sept francs guinéens)');
  expect(text).toContain('90 jours');
  const bare = JSON.stringify(letterDocument({ ...dossierFixture(true), schedule: null, letter: { signatoryName: 'A', signatoryRole: 'B', place: 'C', validityDays: null } }).blocks);
  expect(bare).not.toContain('montant');
  expect(bare).not.toContain('valable');
});

test('an internal cost cannot enter the frozen content', () => {
  const input = dossierFixture(true), line = input.schedule!.lines[0];
  expect(() => factoryInputSchema.parse({ ...input, schedule: { ...input.schedule, lines: [{ ...line, unitCostMinor: '1' }] } })).toThrow();
  expect(() => factoryInputSchema.parse({ ...input, margin: 1 })).toThrow();
});

test('formula-like requirements stay text in the workbook', () => {
  const input = dossierFixture(true);
  input.requirements[0].title = '=HYPERLINK("x")';
  const sheet = unzip(complianceWorkbook(input))['xl/worksheets/sheet1.xml'];
  expect(sheet).toContain('=HYPERLINK(&quot;x&quot;)</t>');
  expect(sheet).not.toContain('<f>');
});

test('the matrix shows the recorded decision and its evidence, and stays a draft while one is missing', () => {
  const input = dossierFixture(true), cells = () => unzip(complianceWorkbook(input))['xl/worksheets/sheet1.xml'];
  expect(complianceDocument(input).draft).toBeNull();
  expect(cells()).toContain('Justificatif : Quitus fiscal 4e trimestre');
  input.requirements[0].compliance = 'unmet';
  input.requirements[1].compliance = 'unknown';
  expect(complianceDocument(input).draft).toContain('conformité à déterminer pour 1 exigence');
  expect(cells()).toContain('Non conforme');
  expect(pointsToCheck(input).join()).toContain('(page 12) : non conforme');
  input.requirements[1].mandatory = 'no';
  expect(complianceDocument(input).draft).toBeNull();
});

test('a requirement nobody has read is shown as such, after the others, and counted apart', () => {
  const input = dossierFixture(true);
  input.requirements[0] = { ...input.requirements[0], title: 'Exigence brute', validated: false, compliance: 'unknown', evidence: null };
  const table = complianceDocument(input).blocks[0], rows = table.type === 'table' ? table.rows : [];
  expect(rows.map(row => [row[0], row[5]])).toEqual([['1', 'Conforme'], ['2', 'Conforme'], ['3', 'Non relue']]);
  expect(rows[2][1]).toBe('Exigence brute');
  expect(unzip(complianceWorkbook(input))['xl/worksheets/sheet1.xml']).toContain('Non relue');
  // Not read is one reason, not two: no decision is expected yet.
  expect(complianceDocument(input).draft).toBe('Brouillon : 1 exigence non relue.');
  const points = pointsToCheck(input).join('\n');
  expect(points).toContain('1 exigence relevée n’a pas été relue.');
  expect(points).not.toContain('« Exigence brute »');
});

test('the totals are those of the compliance page', () => {
  const item = (changes: object) => ({ validated: true, mandatory: 'yes' as const, compliance: 'met' as const, evidence: 'Preuve', answeredIn: ['Méthodologie'], ...changes });
  const requirements = [item({}), item({ evidence: null }), item({ compliance: 'unknown', mandatory: 'unknown' }), item({ compliance: 'unmet' }), item({ compliance: 'unmet', mandatory: 'no', answeredIn: [] }), item({ validated: false, compliance: 'unknown', answeredIn: [] })];
  expect(requirementTotals(requirements)).toEqual({ total: 6, validated: 5, unmet: 1, toJustify: 2, unanswered: 0 });
});

test('the page names the blanks of the letter, and how to correct a frozen bid', () => {
  const page = (stage: string, validated: boolean) => ({ bid: { id: 'b', title: 'B', stage, version: 1 }, sections: [{ title: 'Planning', validated, unverified: [] }], missingSections: [], requirements: { total: 1, validated: 1, unanswered: 0, unmet: 0, toJustify: 0 }, offers: [], pieces: [] });
  const letter = { signatoryName: ' ', signatoryRole: 'Gérante', place: '' };
  expect(remarks(page('approved', true), 'validated', letter)).toEqual(['Lettre de soumission, à compléter : nom du signataire, lieu de signature. Elle portera la mention « Brouillon ».']);
  expect(remarks(page('approved', true), 'validated', { signatoryName: 'A', signatoryRole: 'B', place: 'C' })).toEqual([]);
  expect(correctionPath(page('approved', false), 'validated')).toContain('rouvrez-la');
  expect(correctionPath(page('approved', true), 'draft')).toContain('l’approuver de nouveau');
  expect(correctionPath(page('in_review', false), 'validated')).toContain('renvoyer en rédaction');
  for (const [stage, validated] of [['drafting', false], ['approved', true]] as const) expect(correctionPath(page(stage, validated), 'validated')).toBeNull();
});

test('the dossier lists every file with its digest, its state and the approved version', async () => {
  for (const approved of [true, false]) {
    const { bytes, name, sha256 } = await produce('dossier_zip', dossierFixture(approved), tools), files = unzip(bytes, 'latin1'), manifest = JSON.parse(Buffer.from(files['99_Interne_a_retirer/manifest.json'], 'latin1').toString());
    const digest = (path: string) => createHash('sha256').update(Buffer.from(files[path], 'latin1')).digest('hex');
    expect(sha256).toBe(createHash('sha256').update(bytes).digest('hex'));
    expect(name.includes('BROUILLON')).toBe(!approved);
    expect(manifest.status).toBe(approved ? 'approuvé' : 'brouillon');
    expect(manifest.bid).toMatchObject({ version: 7, approvedVersion: approved ? 7 : null });
    expect(manifest.files.map((file: { path: string }) => file.path).sort()).toEqual(Object.keys(files).filter(path => !/(^|\/)(manifest\.json|SHA256SUMS)$/.test(path)).sort());
    for (const file of manifest.files) expect(digest(file.path)).toBe(file.sha256);
    // Each list covers its own folder: the one for the buyer survives the removal of the internal folder.
    const listed = (folder: string) => files[`${folder}SHA256SUMS`].trim().split('\n').map(line => line.split('  ')).map(([sum, path]) => { expect(digest(folder + path)).toBe(sum); return folder + path; });
    const internal = '99_Interne_a_retirer/', outside = Object.keys(files).filter(path => !path.startsWith(internal));
    expect(listed('').concat('SHA256SUMS').sort()).toEqual(outside.sort());
    expect(listed(internal).sort()).toEqual([`${internal}Fiche_de_controle.pdf`, `${internal}manifest.json`]);
    expect(files.SHA256SUMS).not.toContain('Interne');
    expect(outside.filter(path => /manifest|controle/i.test(path))).toEqual([]);
    const states = new Set(manifest.files.map((file: { status: string }) => file.status));
    expect(states.has('brouillon')).toBe(!approved);
    expect(states.has('validé')).toBe(approved);
  }
});

test('one unvalidated piece keeps an approved dossier a draft', async () => {
  const input = dossierFixture(true), { bytes } = await produce('dossier_zip', { ...input, schedule: { ...input.schedule!, validated: false } }, tools);
  expect(JSON.parse(unzip(bytes)['99_Interne_a_retirer/manifest.json'])).toMatchObject({ status: 'brouillon', bid: { approvedVersion: 7 } });
});

test('an approved bid with an unvalidated section, a missing one and a draft offer says so everywhere', async () => {
  const input = dossierFixture(true);
  // As frozen for a dossier: the unvalidated section is named, its text stays out.
  input.leftOutSections = [input.sections.splice(1, 1)[0].title];
  input.sections[2].unverified = ['Deux ingénieurs réseau.'];
  input.missingSections = ['Moyens matériels'];
  input.schedule = { ...input.schedule!, validated: false };
  const { bytes, name } = await produce('dossier_zip', input, tools), files = unzip(bytes), manifest = JSON.parse(files['99_Interne_a_retirer/manifest.json']);
  expect(name).toContain('BROUILLON');
  expect(manifest).toMatchObject({
    status: 'brouillon', bid: { approvedVersion: 7 }, financialOffer: { version: 3, status: 'brouillon' },
    memoir: { missingSections: ['Moyens matériels'], unvalidatedSections: ['Méthodologie'], unsourcedClaims: [{ section: 'Moyens humains', count: 1 }] },
  });
  expect(manifest.files.find((file: { path: string }) => file.path === '02_Memoire_technique.docx').status).toBe('brouillon');
  expect(files['02_Memoire_technique.pdf']).toContain('Sections non validées, non incluses');
  expect(files['02_Memoire_technique.pdf']).not.toContain('Phase 1');
  for (const text of ['« Moyens matériels » absente', '« Méthodologie » non validée', 'Deux ingénieurs réseau.', 'encore en brouillon']) expect(files['99_Interne_a_retirer/Fiche_de_controle.pdf']).toContain(text);

  const shown = remarks({
    bid: { id: 'b', title: 'B', stage: 'approved', version: 7 }, sections: [...input.sections, { title: 'Méthodologie', validated: false, unverified: [] }], missingSections: input.missingSections, requirements: { total: 1, validated: 1, unanswered: 0, unmet: 0, toJustify: 0 }, offers: [], pieces: [],
  }, 'draft', input.letter).join('\n');
  for (const text of ['absentes : Moyens matériels', 'non validées : Méthodologie', '1 affirmation sans source', 'Offre financière encore en brouillon']) expect(shown).toContain(text);
});

test('claims without a source and expired pieces reach the control sheet', () => {
  const input = dossierFixture(true);
  input.sections[0].unverified = ['Nous avons équipé dix sites.'];
  input.pieces[0] = { ...input.pieces[0], validity: 'expired', expiresOn: '2026-01-31' };
  const points = pointsToCheck(input).join('\n');
  expect(points).toContain('Nous avons équipé dix sites.');
  expect(points).toContain('expirée le 31/01/2026');
});

test('the renderer exchanges whole files, refuses links and reports an engine that is absent or stuck', async () => {
  const root = await mkdtemp(join(tmpdir(), 't360-render-')), inbox = join(root, 'in'), out = join(root, 'out');
  const code = (work: Promise<unknown>) => work.then(() => 'ok', error => error.code);
  try {
    await mkdir(inbox); await mkdir(out);
    expect(await code(createRenderer(root)('x'))).toBe('renderer_unavailable');
    await writeFile(join(out, 'alive'), '');
    expect(await code(createRenderer(root, { timeoutMs: 300 })('x'))).toBe('render_timeout');
    await writeFile(join(root, 'secret'), '%PDF-secret');
    const answer = async (reply: (id: string, html: string) => Promise<void>) => {
      const result = code(createRenderer(root, { timeoutMs: 5000 })('<p>page</p>').then(bytes => { throw { code: bytes.toString() }; }));
      let name: string | undefined;
      while (!(name = (await readdir(inbox)).find(entry => entry.endsWith('.html')))) await new Promise(resolve => setTimeout(resolve, 10));
      await reply(name.slice(0, -5), await readFile(join(inbox, name), 'utf8'));
      return result;
    };
    expect(await answer((id, html) => writeFile(join(out, `${id}.pdf`), `%PDF-${html}%%EOF`))).toBe('%PDF-<p>page</p>%%EOF');
    // A file cut before its end is refused, not handed over.
    expect(await answer((id, html) => writeFile(join(out, `${id}.pdf`), `%PDF-${html}`))).toBe('render_failed');
    expect(await answer(id => writeFile(join(out, `${id}.err`), 'render_too_large'))).toBe('render_too_large');
    expect(jobErrors.render_too_large).toContain('aucun fichier n’a été produit');
    expect(await answer(id => writeFile(join(out, `${id}.pdf`), 'not a pdf'))).toBe('render_failed');
    expect(await answer(id => writeFile(join(out, `${id}.err`), 'render_timeout'))).toBe('render_timeout');
    expect(await answer(id => symlink(join(root, 'secret'), join(out, `${id}.pdf`)))).not.toContain('secret');
    // Nothing is left in clear in the shared directory.
    expect([await readdir(inbox), await readdir(out)]).toEqual([[], ['alive']]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
