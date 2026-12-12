// Exact price calculation, shared by the server and the page. No floating point:
// quantities are decimal strings, amounts are BigInt minor units.
//
// Rounding, always half up to the currency's smallest unit, at each visible step:
//   line gross    = round(quantity x unit price)
//   line net      = line gross - round(line gross x line discount)
//   subtotal      = sum of line nets
//   net (HT)      = subtotal - round(subtotal x offer discount)
//   each tax      = round(net x rate), computed independently on the net amount
//   gross (TTC)   = net + sum of taxes
// Each printed amount can therefore be recomputed from the printed amounts above it.

export const currencyDecimals = { GNF: 0, XOF: 0, EUR: 2, USD: 2 } as const;
export type Currency = keyof typeof currencyDecimals;

const ZERO = BigInt(0), TEN = BigInt(10), FULL_RATE = BigInt(10000);
export const QUANTITY_DECIMALS = 6;
const QUANTITY_SCALE = TEN ** BigInt(QUANTITY_DECIMALS);
/** Excel keeps 15 significant digits: beyond, a spreadsheet would silently show another amount. */
export const MAX_AMOUNT = BigInt('999999999999999');

export class CalculationError extends Error {}

function divideHalfUp(numerator: bigint, denominator: bigint) {
  return (numerator * BigInt(2) + denominator) / (denominator * BigInt(2));
}

function bounded(amount: bigint) {
  if (amount < ZERO || amount > MAX_AMOUNT) throw new CalculationError('Montant hors limites (15 chiffres au plus).');
  return amount;
}

/** "1 234,5" -> "1234.5"; null when the text is not a positive decimal with at most `decimals` places. */
export function normalizeDecimal(text: string, decimals: number): string | null {
  const match = /^(\d{1,15})(?:[.,](\d+))?$/.exec(text.replace(/[\s  ]/g, ''));
  if (!match) return null;
  const whole = match[1].replace(/^0+(?=\d)/, ''), fraction = (match[2] ?? '').replace(/0+$/, '');
  if (fraction.length > decimals) return null;
  return fraction ? `${whole}.${fraction}` : whole;
}

function toScaled(text: string, decimals: number) {
  const clean = normalizeDecimal(text, decimals);
  if (clean === null) return null;
  const [whole, fraction = ''] = clean.split('.');
  return BigInt(whole + fraction.padEnd(decimals, '0'));
}

/** "125,50" in EUR -> "12550". */
export function parseAmount(text: string, currency: Currency): string | null {
  const minor = toScaled(text, currencyDecimals[currency]);
  return minor === null || minor > MAX_AMOUNT ? null : minor.toString();
}

/** "12,5" (percent) -> 1250 basis points. */
export function parseRate(text: string): number | null {
  const points = toScaled(text, 2);
  return points === null || points > FULL_RATE ? null : Number(points);
}

/** Plain decimal text, as a spreadsheet or an input expects it: 12550 EUR -> "125.50". */
export function amountToDecimal(minor: bigint | string, currency: Currency) {
  const decimals = currencyDecimals[currency], value = BigInt(minor), negative = value < ZERO;
  const digits = (negative ? -value : value).toString().padStart(decimals + 1, '0');
  const text = decimals ? `${digits.slice(0, -decimals)}.${digits.slice(-decimals)}` : digits;
  return negative ? `-${text}` : text;
}

export function formatAmount(minor: bigint | string, currency: Currency) {
  const [whole, fraction] = amountToDecimal(minor, currency).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}${fraction ? `,${fraction}` : ''} ${currency}`;
}
export const rateToText = (basisPoints: number) => (basisPoints / 100).toString().replace('.', ',');

/** What the buyer may see. Costs are never part of this type. */
export type OfferLine = { id: string; reference: string; designation: string; unit: string; quantity: string; unitPriceMinor: string; discountBasisPoints: number };
export type OfferTax = { id: string; label: string; rateBasisPoints: number };

function applyRate(amount: bigint, basisPoints: number) {
  if (!Number.isInteger(basisPoints) || basisPoints < 0 || basisPoints > 10000) throw new CalculationError('Taux invalide (0 à 100 %).');
  return divideHalfUp(amount * BigInt(basisPoints), FULL_RATE);
}

function multiply(quantity: string, unitAmount: string) {
  const scaled = toScaled(quantity, QUANTITY_DECIMALS);
  if (scaled === null || scaled === ZERO) throw new CalculationError('Quantité invalide : nombre positif, six décimales au plus.');
  if (!/^\d{1,15}$/.test(unitAmount)) throw new CalculationError('Prix unitaire invalide.');
  return bounded(divideHalfUp(scaled * BigInt(unitAmount), QUANTITY_SCALE));
}

export function calculateOffer(lines: readonly OfferLine[], discountBasisPoints: number, taxes: readonly OfferTax[]) {
  if (!lines.length) throw new CalculationError('Ajoutez au moins une ligne.');
  if (new Set(lines.map(line => line.id)).size !== lines.length || new Set(taxes.map(tax => tax.id)).size !== taxes.length) throw new CalculationError('Ligne ou taxe en double.');
  const totals = lines.map(line => {
    const grossMinor = multiply(line.quantity, line.unitPriceMinor);
    return { id: line.id, grossMinor, netMinor: grossMinor - applyRate(grossMinor, line.discountBasisPoints) };
  });
  const subtotalMinor = bounded(totals.reduce((sum, line) => sum + line.netMinor, ZERO));
  const discountMinor = applyRate(subtotalMinor, discountBasisPoints);
  const netMinor = subtotalMinor - discountMinor;
  const taxAmounts = taxes.map(tax => ({ ...tax, amountMinor: applyRate(netMinor, tax.rateBasisPoints) }));
  const taxMinor = taxAmounts.reduce((sum, tax) => sum + tax.amountMinor, ZERO);
  return { lines: totals, subtotalMinor, discountMinor, netMinor, taxes: taxAmounts, taxMinor, grossMinor: bounded(netMinor + taxMinor) };
}

/**
 * Internal result. `unitCosts` maps a line id to its unit cost; a line without a cost is
 * reported as missing instead of being counted as free.
 */
export function calculateMargin(lines: readonly OfferLine[], unitCosts: Readonly<Record<string, string>>, netMinor: bigint) {
  const missing = lines.filter(line => unitCosts[line.id] === undefined).map(line => line.id);
  const costMinor = bounded(lines.reduce((sum, line) => unitCosts[line.id] === undefined ? sum : sum + multiply(line.quantity, unitCosts[line.id]), ZERO));
  if (missing.length) return { costMinor, missing, marginMinor: null, marginBasisPoints: null };
  const marginMinor = netMinor - costMinor;
  // Share of the selling price, truncated; display only.
  return { costMinor, missing, marginMinor, marginBasisPoints: netMinor === ZERO ? null : Number(marginMinor * FULL_RATE / netMinor) };
}

/** Unit price that leaves the wanted margin on the selling price, before any discount. */
export function priceForMargin(unitCostMinor: string, marginBasisPoints: number) {
  if (marginBasisPoints < 0 || marginBasisPoints >= 10000) throw new CalculationError('La marge doit être inférieure à 100 %.');
  return bounded(divideHalfUp(BigInt(unitCostMinor) * FULL_RATE, FULL_RATE - BigInt(marginBasisPoints))).toString();
}
