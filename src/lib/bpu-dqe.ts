import { z } from 'zod';
import { amountInWords } from './amount-in-words';
import { amountToDecimal, calculateOffer, CalculationError, currencyDecimals, formatAmount, QUANTITY_DECIMALS, normalizeDecimal, rateToText, type Currency } from './financial-calculation';
import { renderWorkbook, type Cell, type CellStyle } from './xlsx-writer';

const id = z.string().trim().min(1).max(200), basisPoints = z.number().int().min(0).max(10000);
export const currencySchema = z.enum(Object.keys(currencyDecimals) as [Currency, ...Currency[]]);

// Every object is strict: an internal cost added by mistake is an error, not a leak.
export const offerLineSchema = z.object({
  id,
  reference: z.string().trim().max(60),
  designation: z.string().trim().min(1).max(500),
  unit: z.string().trim().min(1).max(30),
  quantity: z.string().max(30).refine(value => { const clean = normalizeDecimal(value, QUANTITY_DECIMALS); return clean !== null && clean !== '0'; }),
  unitPriceMinor: z.string().regex(/^\d{1,15}$/),
  discountBasisPoints: basisPoints,
}).strict();
export const offerTaxSchema = z.object({ id, label: z.string().trim().min(1).max(100), rateBasisPoints: basisPoints }).strict();

export const priceScheduleSchema = z.object({
  companyName: z.string().trim().min(1).max(300),
  title: z.string().trim().min(1).max(300),
  tenderTitle: z.string().trim().min(1).max(500).nullable(),
  currency: currencySchema,
  version: z.number().int().positive(),
  issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validated: z.boolean(),
  lines: z.array(offerLineSchema).min(1).max(300),
  discountBasisPoints: basisPoints,
  taxes: z.array(offerTaxSchema).max(20),
}).strict();
export type PriceSchedule = z.infer<typeof priceScheduleSchema>;
export type PriceScheduleKind = 'bpu' | 'dqe';

/** The only door between an offer and a document given to the buyer. */
export function buildBpuDqe(input: unknown) {
  const schedule = priceScheduleSchema.parse(input);
  return { ...schedule, totals: calculateOffer(schedule.lines, schedule.discountBasisPoints, schedule.taxes) };
}

const INK = '1F2A44', LIGHT = 'EEF1F6';
const header: CellStyle = { bold: true, color: 'FFFFFF', fill: INK, border: true, align: 'center', wrap: true };
const text: CellStyle = { border: true, wrap: true, align: 'left' };
const center: CellStyle = { border: true, align: 'center', wrap: true };
const number = (format: string, extra: CellStyle = {}): CellStyle => ({ border: true, align: 'right', format, ...extra });
const percent = (points: number) => (points / 10000).toFixed(4);
const rowHeight = (content: string, width: number) => Math.max(18, Math.ceil(content.length / width) * 14 + 4);

export function renderPriceSchedule(kind: PriceScheduleKind, input: unknown): Buffer {
  const schedule = buildBpuDqe(input), { currency, lines, totals } = schedule;
  const decimals = currencyDecimals[currency], moneyFormat = `#,##0${decimals ? `.${'0'.repeat(decimals)}` : ''}_)`;
  const discounted = lines.some(line => line.discountBasisPoints > 0), dqe = kind === 'dqe';
  const money = (minor: bigint | string, extra: CellStyle = {}, formula?: string): Cell => ({ number: amountToDecimal(minor, currency), formula, style: number(moneyFormat, extra) });

  const headings = ['N°', 'Référence', 'Désignation', 'Unité', ...(dqe ? ['Quantité', `Prix unitaire HT (${currency})`] : [`Prix unitaire HT en chiffres (${currency})`, 'Prix unitaire HT en lettres']), ...(discounted ? ['Remise'] : []), ...(dqe ? [`Total HT (${currency})`] : [])];
  const widths = [6, 14, dqe ? 58 : 46, 10, ...(dqe ? [13, 19] : [20, 44]), ...(discounted ? [10] : []), ...(dqe ? [20] : [])];
  const last = headings.length - 1, lastColumn = String.fromCharCode(65 + last), labelColumn = String.fromCharCode(64 + last);
  const merges: string[] = [], rows: { cells: Cell[]; height?: number }[] = [];
  const wide = (content: string, style: CellStyle, height?: number) => {
    rows.push({ cells: [{ text: content, style }], height });
    merges.push(`A${rows.length}:${lastColumn}${rows.length}`);
  };

  wide(schedule.companyName, { bold: true, size: 12, color: INK }, 20);
  wide(dqe ? 'DEVIS QUANTITATIF ET ESTIMATIF' : 'BORDEREAU DES PRIX UNITAIRES', { bold: true, size: 16, color: INK }, 28);
  if (schedule.tenderTitle) wide(`Marché : ${schedule.tenderTitle}`, { wrap: true }, rowHeight(schedule.tenderTitle, 110));
  wide(`Offre : ${schedule.title} — version ${schedule.version} du ${schedule.issuedOn.split('-').reverse().join('/')} — montants en ${currency}`, { wrap: true, color: '52606D' }, rowHeight(schedule.title, 80));
  if (!schedule.validated) wide('BROUILLON — offre non validée', { bold: true, color: 'B42318', fill: 'FEF3F2', align: 'center' }, 20);
  rows.push({ cells: [] });
  rows.push({ cells: headings.map(content => ({ text: content, style: header })), height: 32 });
  const headerRow = rows.length, firstLine = headerRow + 1;

  lines.forEach((line, index) => {
    const row = rows.length + 1, quantity = normalizeDecimal(line.quantity, QUANTITY_DECIMALS)!, places = quantity.split('.')[1]?.length ?? 0;
    const words = amountInWords(line.unitPriceMinor, currency), discount: Cell[] = discounted ? [{ number: percent(line.discountBasisPoints), style: number('0.00%_);-0.00%_);"–"_)') }] : [];
    const gross = `ROUND(E${row}*F${row},${decimals})`;
    const formula = line.discountBasisPoints ? `${gross}-ROUND(${gross}*G${row},${decimals})` : gross;
    rows.push({
      cells: [
        { number: String(index + 1), style: center }, { text: line.reference, style: text }, { text: line.designation, style: text }, { text: line.unit, style: center },
        ...(dqe ? [{ number: quantity, style: number(`#,##0${places ? `.${'0'.repeat(places)}` : ''}_)`) }, money(line.unitPriceMinor)] : [money(line.unitPriceMinor), { text: words, style: text }]),
        ...discount,
        ...(dqe ? [money(totals.lines[index].netMinor, {}, formula)] : []),
      ],
      height: Math.max(rowHeight(line.designation, dqe ? 54 : 42), rowHeight(line.reference, 13), dqe ? 0 : rowHeight(words, 40)),
    });
  });

  if (dqe) {
    const lastLine = rows.length, at = (row: number) => `${lastColumn}${row}`;
    const total = (label: string, minor: bigint, formula: string, strong = false) => {
      const style: CellStyle = strong ? { bold: true, fill: INK, color: 'FFFFFF' } : { bold: true, fill: LIGHT };
      const row = rows.length + 1, value = money(minor, style, formula);
      rows.push({ cells: [...Array.from({ length: last }, (_, index): Cell => index ? { style: { ...style, border: true } } : { text: `${label}  `, style: { ...style, border: true, align: 'right' } }), value], height: 20 });
      merges.push(`A${row}:${labelColumn}${row}`);
      return row;
    };
    const sum = `SUM(${at(firstLine)}:${at(lastLine)})`;
    let net: number;
    if (schedule.discountBasisPoints) {
      const subtotal = total('Sous-total HT', totals.subtotalMinor, sum);
      const discount = total(`Remise globale (${rateToText(schedule.discountBasisPoints)} %)`, -totals.discountMinor, `-ROUND(${at(subtotal)}*${percent(schedule.discountBasisPoints)},${decimals})`);
      net = total('TOTAL HT', totals.netMinor, `${at(subtotal)}+${at(discount)}`);
    } else net = total('TOTAL HT', totals.netMinor, sum);
    if (totals.taxes.length) {
      const taxRows = totals.taxes.map(tax => total(`${tax.label} (${rateToText(tax.rateBasisPoints)} %)`, tax.amountMinor, `ROUND(${at(net)}*${percent(tax.rateBasisPoints)},${decimals})`));
      total('TOTAL TTC', totals.grossMinor, `${at(net)}+SUM(${at(taxRows[0])}:${at(taxRows[taxRows.length - 1])})`, true);
      const words = `Arrêté le présent devis à la somme de ${amountInWords(totals.grossMinor.toString(), currency)} toutes taxes comprises (${formatAmount(totals.grossMinor, currency)}).`;
      rows.push({ cells: [] });
      wide(words, { italic: true, wrap: true }, rowHeight(words, 110));
    } else {
      const words = `Arrêté le présent devis à la somme de ${amountInWords(totals.netMinor.toString(), currency)} hors taxes (${formatAmount(totals.netMinor, currency)}). Aucune taxe n’est appliquée à cette offre.`;
      rows.push({ cells: [] });
      wide(words, { italic: true, wrap: true }, rowHeight(words, 110));
    }
  }
  rows.push({ cells: [] });
  wide('Fait à ………………………………, le ……… / ……… / …………', {}, 20);
  wide('Nom, qualité, signature et cachet du soumissionnaire :', {}, 20);
  return renderWorkbook({ name: dqe ? 'DQE' : 'BPU', widths, rows, merges, headerRow, landscape: true });
}

export { CalculationError };
