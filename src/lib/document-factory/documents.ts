import { countryName } from '../african-countries';
import { amountInWords } from '../amount-in-words';
import { buildBpuDqe } from '../bpu-dqe';
import { formatAmount, rateToText } from '../financial-calculation';
import { plural } from '../plural';
import { vaultKinds, type VaultKind } from '../vault-kinds';
import { renderWorkbook, type CellStyle } from '../xlsx-writer';
import type { FactoryInput } from './input';
import { readBody, type Block, type FactoryDocument } from './model';
import { missingLetterFields, requirementTotals } from './remarks';

const day = (value: string) => value.slice(0, 10).split('-').reverse().join('/');
const longDay = (value: string) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value));
const quantity = (value: string) => { const [whole, fraction] = value.split('.'); return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${fraction ? `,${fraction}` : ''}`; };
const reference = (input: FactoryInput) => `${input.tender.reference} — version ${input.bid.version} du ${day(input.requestedAt)}`;
const heading = (text: string): Block => ({ type: 'heading', level: 1, text });
const paragraph = (text: string): Block => ({ type: 'paragraph', text });

// A piece is final only when the bid is approved AND the piece itself has been validated.
// Each reason is written on the document, in the words of the person who must act.
function draftNotice(input: FactoryInput, own: string[]) {
  const reasons = [...(input.bid.approvedVersion === null ? ['candidature non approuvée'] : []), ...own];
  return reasons.length ? `Brouillon : ${reasons.join(' ; ')}.` : null;
}

export function memoirDocument(input: FactoryInput): FactoryDocument {
  // Approving a bid does not check its sections. The copy for the buyer does not name the missing ones;
  // the page, the manifest and the control sheet do.
  const missing = input.bid.approvedVersion === null ? input.missingSections.length : 0, open = input.sections.filter(section => !section.validated).length + input.leftOutSections.length;
  return {
    kicker: 'Mémoire technique', title: input.tender.title, company: input.company.legalName, reference: reference(input),
    draft: draftNotice(input, [
      ...(open ? [open === 1 ? '1 section non validée' : `${open} sections non validées`] : []),
      ...(missing ? [missing === 1 ? '1 section à rédiger' : `${missing} sections à rédiger`] : []),
    ]),
    cover: [
      ['Autorité contractante', input.tender.issuer], ['Référence de l’avis', input.tender.reference],
      ...(input.tender.deadlineAt ? [['Date limite de remise', longDay(input.tender.deadlineAt)] as [string, string]] : []),
      ['Candidat', `${input.company.legalName} (${countryName(input.company.country)})`], ['Date du document', longDay(input.requestedAt)],
    ],
    blocks: [
      ...input.sections.flatMap((section): Block[] => [heading(section.title), ...(section.validated ? [] : [{ type: 'notice', text: 'Section en brouillon, non validée.' } as Block]), ...readBody(section.body)]),
      ...(input.leftOutSections.length ? [heading('Sections non validées, non incluses'), { type: 'list', ordered: false, items: input.leftOutSections } as Block] : []),
      ...(missing ? [heading('Sections à rédiger'), { type: 'list', ordered: false, items: input.missingSections } as Block] : []),
    ],
  };
}

export function letterDocument(input: FactoryInput): FactoryDocument {
  const { letter, tender, company } = input, missing = missingLetterFields(letter), fill = (value: string, label: string) => value || `[${label} à compléter]`;
  const schedule = input.schedule && buildBpuDqe(input.schedule);
  const amount = (minor: bigint) => `**${formatAmount(minor, schedule!.currency)}** (${amountInWords(minor.toString(), schedule!.currency)})`;
  const price = !schedule ? [] : [paragraph(schedule.totals.taxes.length
    ? `Le montant de notre offre s’élève à ${amount(schedule.totals.grossMinor)} toutes taxes comprises, soit ${formatAmount(schedule.totals.netMinor, schedule.currency)} hors taxes, selon le devis quantitatif et estimatif joint.`
    : `Le montant de notre offre s’élève à ${amount(schedule.totals.netMinor)} hors taxes, selon le devis quantitatif et estimatif joint.`)];
  const pieces = [
    ...(input.sections.length ? ['Mémoire technique'] : []), ...(input.requirements.length ? ['Matrice de conformité'] : []),
    ...(schedule ? ['Bordereau des prix unitaires et devis quantitatif et estimatif'] : []),
    ...input.pieces.map(piece => `${vaultKinds[piece.kind as VaultKind] ?? piece.kind} : ${piece.label}`),
  ];
  return {
    kicker: 'Lettre de soumission', title: tender.title, company: company.legalName, reference: reference(input), letter: true,
    draft: draftNotice(input, [...(missing.length ? [`à compléter : ${missing.join(', ')}`] : []), ...(schedule && !schedule.validated ? ['offre financière non validée'] : [])]),
    blocks: [
      paragraph(`**${company.legalName}**\n${countryName(company.country)}`), { type: 'space' },
      { type: 'paragraph', align: 'right', text: `À l’attention de\n**${tender.issuer}**` }, { type: 'space' },
      { type: 'paragraph', align: 'right', text: `${fill(letter.place, 'lieu')}, le ${longDay(input.requestedAt)}` }, { type: 'space' },
      paragraph(`**Objet : lettre de soumission — ${tender.title}**\nRéférence de l’avis : ${tender.reference}`),
      paragraph('Madame, Monsieur,'),
      paragraph(`Après avoir pris connaissance du dossier cité en objet, je soussigné(e) ${fill(letter.signatoryName, 'nom')}, agissant en qualité de ${fill(letter.signatoryRole, 'qualité')} au nom et pour le compte de l’entreprise ${company.legalName}, ai l’honneur de vous remettre notre offre.`),
      ...price,
      ...(letter.validityDays ? [paragraph(`Notre offre reste valable pendant ${letter.validityDays} jours à compter de la date limite de remise des offres${tender.deadlineAt ? `, fixée au ${longDay(tender.deadlineAt)}` : ''}.`)] : []),
      ...(pieces.length ? [paragraph('Notre dossier comprend les pièces suivantes :'), { type: 'list', ordered: false, items: pieces } as Block] : []),
      paragraph('Nous restons à votre disposition pour toute précision et vous prions d’agréer, Madame, Monsieur, l’expression de notre considération distinguée.'),
      { type: 'space' },
      { type: 'paragraph', align: 'right', text: `**${fill(letter.signatoryName, 'nom')}**\n${fill(letter.signatoryRole, 'qualité')}\nSignature et cachet` },
    ],
  };
}

const mandatoryLabels = { yes: 'Obligatoire', no: 'Facultative', unknown: 'Non précisé' };
const complianceLabels = { met: 'Conforme', unmet: 'Non conforme', unknown: 'À déterminer' };
/** What a person has read comes first. The rest has no decision yet, whatever was stored, and says so. */
const complianceRows = ({ requirements }: FactoryInput) => [...requirements.filter(item => item.validated), ...requirements.filter(item => !item.validated)];
const complianceLabel = (requirement: FactoryInput['requirements'][number]) => requirement.validated ? complianceLabels[requirement.compliance] : 'Non relue';
const answer = ({ answeredIn, evidence }: FactoryInput['requirements'][number]) => [...(answeredIn.length ? [`Mémoire technique : ${answeredIn.join(', ')}`] : []), ...(evidence ? [`Justificatif : ${evidence}`] : [])].join('\n') || '–';
const complianceDraft = (input: FactoryInput) => {
  const open = input.requirements.filter(requirement => !requirement.validated).length;
  // "Not stated" counts as mandatory until a person decides otherwise, as on the compliance page.
  const undecided = input.requirements.filter(requirement => requirement.validated && requirement.mandatory !== 'no' && requirement.compliance === 'unknown').length;
  return draftNotice(input, [
    ...(open ? [open === 1 ? '1 exigence non relue' : `${open} exigences non relues`] : []),
    ...(undecided ? [undecided === 1 ? 'conformité à déterminer pour 1 exigence' : `conformité à déterminer pour ${undecided} exigences`] : []),
  ]);
};

export function complianceDocument(input: FactoryInput): FactoryDocument {
  return {
    kicker: 'Matrice de conformité', title: input.tender.title, company: input.company.legalName, reference: reference(input), landscape: true, draft: complianceDraft(input),
    blocks: [{
      type: 'table',
      columns: [{ label: 'N°', width: 5, align: 'center' }, { label: 'Exigence', width: 21 }, { label: 'Extrait du dossier', width: 32 }, { label: 'Page', width: 6, align: 'center' }, { label: 'Caractère', width: 10, align: 'center' }, { label: 'Conformité', width: 11, align: 'center' }, { label: 'Réponse', width: 15 }],
      rows: complianceRows(input).map((requirement, index) => [String(index + 1), requirement.title, requirement.quote, String(requirement.page), mandatoryLabels[requirement.mandatory], complianceLabel(requirement), answer(requirement)]),
    }],
  };
}

export function complianceWorkbook(input: FactoryInput): Buffer {
  const border: CellStyle = { border: true, wrap: true, align: 'left' }, center: CellStyle = { ...border, align: 'center' }, header: CellStyle = { ...center, bold: true, color: 'FFFFFF', fill: '1F2A44' };
  const widths = [6, 34, 62, 8, 14, 16, 48], draft = complianceDraft(input), wide = (text: string, style: CellStyle, height: number) => ({ cells: [{ text, style }], height });
  const top = [
    wide(input.company.legalName, { bold: true, size: 12, color: '1F2A44' }, 20), wide('MATRICE DE CONFORMITÉ', { bold: true, size: 16, color: '1F2A44' }, 28),
    wide(`${input.tender.title} — ${reference(input)}`, { color: '52606D', wrap: true }, 18 * Math.ceil((input.tender.title.length + 60) / 170)),
    ...(draft ? [wide(draft, { bold: true, color: 'B42318', fill: 'FEF3F2', wrap: true }, 20)] : []),
  ];
  const rows = [
    ...top, { cells: [] }, { cells: ['N°', 'Exigence', 'Extrait du dossier', 'Page', 'Caractère', 'Conformité', 'Réponse'].map(text => ({ text, style: header })), height: 24 },
    ...complianceRows(input).map((requirement, index) => ({
      cells: [{ number: String(index + 1), style: center }, { text: requirement.title, style: border }, { text: requirement.quote, style: border }, { number: String(requirement.page), style: center }, { text: mandatoryLabels[requirement.mandatory], style: center }, { text: complianceLabel(requirement), style: center }, { text: answer(requirement), style: border }],
      height: Math.min(400, Math.max(20, Math.ceil(requirement.quote.length / 58) * 14 + 6, Math.ceil(requirement.title.length / 32) * 14 + 6, answer(requirement).split('\n').reduce((lines, line) => lines + Math.ceil(line.length / 46), 0) * 14 + 6)),
    })),
  ];
  return renderWorkbook({ name: 'Conformité', widths, rows, merges: top.map((_, index) => `A${index + 1}:G${index + 1}`), headerRow: top.length + 2, landscape: true });
}

export function offerDocument(input: FactoryInput): FactoryDocument {
  const schedule = buildBpuDqe(input.schedule), { currency, lines, totals } = schedule, money = (minor: bigint | string) => formatAmount(BigInt(minor), currency);
  const discounted = lines.some(line => line.discountBasisPoints > 0), discount = (points: number) => points ? `${rateToText(points)} %` : '–';
  const sum = totals.taxes.length ? { label: 'toutes taxes comprises', minor: totals.grossMinor } : { label: 'hors taxes', minor: totals.netMinor };
  return {
    kicker: 'Offre financière', title: input.tender.title, company: input.company.legalName, reference: `${reference(input)} — offre version ${schedule.version}`, landscape: true,
    draft: draftNotice(input, schedule.validated ? [] : ['offre financière non validée']),
    blocks: [
      heading('Bordereau des prix unitaires'),
      {
        type: 'table',
        columns: [{ label: 'N°', width: 5, align: 'center' }, { label: 'Référence', width: 11 }, { label: 'Désignation', width: 32 }, { label: 'Unité', width: 8, align: 'center' }, { label: 'Prix unitaire HT', width: 15, align: 'right' }, { label: 'Prix unitaire HT en lettres', width: 29 }, ...(discounted ? [{ label: 'Remise', width: 8, align: 'center' as const }] : [])],
        rows: lines.map((line, index) => [String(index + 1), line.reference, line.designation, line.unit, money(line.unitPriceMinor), amountInWords(line.unitPriceMinor, currency), ...(discounted ? [discount(line.discountBasisPoints)] : [])]),
      },
      { type: 'heading', level: 1, text: 'Devis quantitatif et estimatif', newPage: true },
      {
        type: 'table',
        columns: [{ label: 'N°', width: 5, align: 'center' }, { label: 'Référence', width: 11 }, { label: 'Désignation', width: 36 }, { label: 'Unité', width: 8, align: 'center' }, { label: 'Quantité', width: 10, align: 'right' }, { label: 'Prix unitaire HT', width: 15, align: 'right' }, ...(discounted ? [{ label: 'Remise', width: 8, align: 'center' as const }] : []), { label: 'Total HT', width: 17, align: 'right' }],
        rows: lines.map((line, index) => [String(index + 1), line.reference, line.designation, line.unit, quantity(line.quantity), money(line.unitPriceMinor), ...(discounted ? [discount(line.discountBasisPoints)] : []), money(totals.lines[index].netMinor)]),
        totals: [
          ...(schedule.discountBasisPoints ? [['Sous-total HT', money(totals.subtotalMinor)], [`Remise globale (${rateToText(schedule.discountBasisPoints)} %)`, money(-totals.discountMinor)]] as [string, string][] : []),
          ['Total HT', money(totals.netMinor)],
          ...totals.taxes.map(tax => [`${tax.label} (${rateToText(tax.rateBasisPoints)} %)`, money(tax.amountMinor)] as [string, string]),
          ...(totals.taxes.length ? [['Total TTC', money(totals.grossMinor)] as [string, string]] : []),
        ],
      },
      paragraph(`Arrêté le présent devis à la somme de ${amountInWords(sum.minor.toString(), currency)} ${sum.label} (${money(sum.minor)}).`),
      { type: 'space' },
      paragraph('Fait à ………………………………, le ……… / ……… / …………\nNom, qualité, signature et cachet du soumissionnaire :'),
    ],
  };
}

/** Everything a person should look at before sending, whatever the status of the bid. */
export function pointsToCheck(input: FactoryInput): string[] {
  const { total, validated, unanswered } = requirementTotals(input.requirements);
  return [
    ...(input.bid.approvedVersion === null ? ['La candidature n’est pas approuvée : tous les documents portent la mention « brouillon ».'] : []),
    ...(input.tender.demo ? ['L’avis est une donnée de démonstration, pas une publication officielle.'] : []),
    ...input.missingSections.map(title => `Mémoire : section « ${title} » absente.`),
    ...input.leftOutSections.map(title => `Mémoire : section « ${title} » non validée, laissée hors du dossier.`),
    ...input.sections.filter(section => !section.validated).map(section => `Mémoire : section « ${section.title} » non validée.`),
    ...input.sections.flatMap(section => section.unverified.map(claim => `Mémoire, « ${section.title} », affirmation sans source : ${claim}`)),
    ...(input.requirements.length ? [] : ['Aucune exigence extraite du dossier n’est rattachée à la candidature.']),
    ...(total > validated ? [`${plural(total - validated, 'exigence relevée n’a pas été relue', 'exigences relevées n’ont pas été relues')}.`] : []),
    ...input.requirements.filter(requirement => requirement.validated && requirement.mandatory !== 'no' && (requirement.compliance !== 'met' || !requirement.evidence)).map(requirement => `Exigence « ${requirement.title} » (page ${requirement.page}) : ${requirement.compliance === 'unmet' ? 'non conforme' : requirement.compliance === 'unknown' ? 'conformité à déterminer' : 'déclarée conforme, sans justificatif'}.`),
    ...(unanswered ? [`${plural(unanswered, 'exigence validée n’est citée', 'exigences validées ne sont citées')} par aucune section du mémoire.`] : []),
    ...(!input.schedule ? ['Aucune offre financière n’est jointe.'] : input.schedule.validated ? [] : ['L’offre financière est encore en brouillon.']),
    ...missingLetterFields(input.letter).map(field => `Lettre de soumission : ${field} à compléter.`),
    ...(input.pieces.length ? [] : ['Aucune pièce administrative n’est jointe.']),
    ...input.pieces.flatMap(piece => piece.validity === 'expired' ? [`Pièce « ${piece.label} » expirée le ${day(piece.expiresOn!)}.`] : piece.validity === 'expiring' ? [`Pièce « ${piece.label} » : expire le ${day(piece.expiresOn!)}.`] : piece.validity === 'not_yet_valid' ? [`Pièce « ${piece.label} » : pas encore valable.`] : piece.validity === 'expiry_unknown' ? [`Pièce « ${piece.label} » : date d’expiration non renseignée.`] : []),
  ];
}

export function controlDocument(input: FactoryInput, files: readonly { path: string; status: string }[]): FactoryDocument {
  const points = pointsToCheck(input);
  return {
    kicker: 'Fiche de contrôle interne', title: input.tender.title, company: input.company.legalName, reference: reference(input), draft: null,
    blocks: [
      { type: 'notice', text: 'Document interne à l’entreprise. Avant toute remise, supprimez le dossier 99_Interne_a_retirer, qui contient cette fiche et manifest.json : ils nomment les points faibles de la candidature.' },
      paragraph(input.bid.approvedVersion === null ? 'Candidature non approuvée au moment de la production.' : `Candidature approuvée en version ${input.bid.approvedVersion}${input.bid.approvedAt ? `, le ${longDay(input.bid.approvedAt)}` : ''}.`),
      paragraph('Aucun envoi n’est effectué par Tender360 : la remise du dossier reste à la charge de l’entreprise.'),
      heading('Points à vérifier'), points.length ? { type: 'list', ordered: false, items: points } : paragraph('Aucun point relevé automatiquement. La relecture humaine reste nécessaire.'),
      heading('Contenu du dossier'), { type: 'table', columns: [{ label: 'Fichier', width: 70 }, { label: 'État', width: 30 }], rows: files.map(file => [file.path, file.status]) },
    ],
  };
}
