import { createHash } from 'node:crypto';
import { renderPriceSchedule } from '../bpu-dqe';
import { fileTypes } from '../file-type';
import { buildZip } from '../zip';
import { complianceDocument, complianceWorkbook, controlDocument, letterDocument, memoirDocument, offerDocument } from './documents';
import { renderDocx } from './docx';
import { renderHtml } from './html';
import type { FactoryInput } from './input';
import { documentKinds, type DocumentKind } from './kinds';
import type { FactoryDocument } from './model';

export class ProductionError extends Error {
  constructor(readonly code: string) { super(code); this.name = 'ProductionError'; }
}

export type Tools = {
  renderPdf: (html: string) => Promise<Buffer>;
  openPiece: (piece: FactoryInput['pieces'][number]) => Promise<Buffer>;
  /** Called between two steps; throws when the job has been cancelled or taken over. */
  progress: (percent: number) => Promise<void>;
};

const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const ascii = (value: string, length: number) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, length) || 'document';

const builders: Record<string, (input: FactoryInput) => FactoryDocument> = { memoir: memoirDocument, letter: letterDocument, compliance: complianceDocument, offer: offerDocument };

async function single(kind: Exclude<DocumentKind, 'dossier_zip'>, input: FactoryInput, tools: Tools) {
  if (kind === 'compliance_xlsx') return { bytes: complianceWorkbook(input), draft: complianceDocument(input).draft !== null };
  const [name, format] = kind.split('_'), document = builders[name](input);
  return { bytes: format === 'docx' ? renderDocx(document) : await tools.renderPdf(renderHtml(document)), draft: document.draft !== null };
}

/** Everything that must not reach the buyer is in one folder: deleting it is enough. */
export const INTERNAL_FOLDER = '99_Interne_a_retirer';

type Entry = { path: string; bytes: Buffer; status: 'brouillon' | 'validé' | 'pièce déposée' | 'usage interne' };

async function dossier(input: FactoryInput, tools: Tools) {
  const entries: Entry[] = [];
  const steps: [string, Exclude<DocumentKind, 'dossier_zip'>][] = [
    ['01_Lettre_de_soumission.docx', 'letter_docx'], ['01_Lettre_de_soumission.pdf', 'letter_pdf'],
    ...(input.sections.length ? [['02_Memoire_technique.docx', 'memoir_docx'], ['02_Memoire_technique.pdf', 'memoir_pdf']] as [string, 'memoir_docx' | 'memoir_pdf'][] : []),
    ...(input.requirements.length ? [['03_Matrice_de_conformite.xlsx', 'compliance_xlsx'], ['03_Matrice_de_conformite.pdf', 'compliance_pdf']] as [string, 'compliance_xlsx' | 'compliance_pdf'][] : []),
    ...(input.schedule ? [['04_Offre_financiere/Offre_financiere.pdf', 'offer_pdf']] as [string, 'offer_pdf'][] : []),
  ];
  const count = steps.length + input.pieces.length + 2;
  for (const [path, kind] of steps) {
    const { bytes, draft } = await single(kind, input, tools);
    entries.push({ path, bytes, status: draft ? 'brouillon' : 'validé' });
    await tools.progress(Math.round(entries.length / count * 95));
  }
  if (input.schedule) for (const kind of ['bpu', 'dqe'] as const) {
    // The workbook says "draft" for the same reasons as the PDF: offer not validated or bid not approved.
    const validated = input.schedule.validated && input.bid.approvedVersion !== null;
    entries.push({ path: `04_Offre_financiere/${kind.toUpperCase()}.xlsx`, bytes: renderPriceSchedule(kind, { ...input.schedule, validated }), status: validated ? 'validé' : 'brouillon' });
  }
  for (const [index, piece] of input.pieces.entries()) {
    const extension = /\.([A-Za-z0-9]{1,5})$/.exec(piece.fileName)?.[1].toLowerCase() ?? 'bin';
    entries.push({ path: `05_Pieces_administratives/${String(index + 1).padStart(2, '0')}_${ascii(piece.label, 60)}.${extension}`, bytes: await tools.openPiece(piece), status: 'pièce déposée' });
    await tools.progress(Math.round(entries.length / count * 95));
  }
  const draft = input.bid.approvedVersion === null || input.leftOutSections.length > 0 || entries.some(entry => entry.status === 'brouillon');
  const control = await tools.renderPdf(renderHtml(controlDocument(input, entries)));
  entries.push({ path: `${INTERNAL_FOLDER}/Fiche_de_controle.pdf`, bytes: control, status: 'usage interne' });

  const manifest = {
    format: 'tender360-dossier/2', status: draft ? 'brouillon' : 'approuvé', producedAt: input.requestedAt,
    company: input.company.legalName, tender: { reference: input.tender.reference, title: input.tender.title, issuer: input.tender.issuer },
    bid: { id: input.bid.id, stage: input.bid.stage, version: input.bid.version, approvedVersion: input.bid.approvedVersion, approvedAt: input.bid.approvedAt },
    memoir: {
      missingSections: input.missingSections,
      unvalidatedSections: [...input.leftOutSections, ...input.sections.filter(section => !section.validated).map(section => section.title)],
      unsourcedClaims: input.sections.filter(section => section.unverified.length).map(section => ({ section: section.title, count: section.unverified.length })),
    },
    financialOffer: input.schedule && { version: input.schedule.version, status: input.schedule.validated ? 'validée' : 'brouillon' },
    submission: 'Aucune remise n’est effectuée par Tender360.',
    files: entries.map(({ path, bytes, status }) => ({ path, sha256: digest(bytes), bytes: bytes.length, status })),
  };
  const files = [...entries, { path: `${INTERNAL_FOLDER}/manifest.json`, bytes: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`) }];
  // One list in each place, with paths relative to it. "sha256sum -c SHA256SUMS" therefore still
  // succeeds once the internal folder is deleted, and the list given to the buyer does not name it.
  const isInternal = (path: string) => path.startsWith(`${INTERNAL_FOLDER}/`);
  const sums = (internal: boolean) => Buffer.from(files.filter(file => isInternal(file.path) === internal).map(file => `${digest(file.bytes)}  ${internal ? file.path.slice(INTERNAL_FOLDER.length + 1) : file.path}\n`).join(''));
  return { bytes: buildZip([...files, { path: `${INTERNAL_FOLDER}/SHA256SUMS`, bytes: sums(true) }, { path: 'SHA256SUMS', bytes: sums(false) }]), draft };
}

export async function produce(kind: DocumentKind, input: FactoryInput, tools: Tools) {
  const { label, extension } = documentKinds[kind];
  const { bytes, draft } = kind === 'dossier_zip' ? await dossier(input, tools) : await single(kind, input, tools);
  const name = `${label}${draft ? ' BROUILLON' : ''} - ${input.bid.title}`.replace(/[\u0000-\u001f\\/:*?"<>|]/g, ' ').slice(0, 140).trim();
  return { bytes, name: `${name}.${extension}`, mediaType: extension === 'zip' ? 'application/zip' : fileTypes[extension], sha256: digest(bytes) };
}
