import { z } from 'zod';
import { planPolicy } from './plan-entitlements';

export type PlanName = keyof typeof planPolicy;
export const planNames = Object.keys(planPolicy) as PlanName[];

const amount = z.string().regex(/^[1-9]\d{0,17}$/);
const schema = z.object({
  currency: z.literal('GNF'),
  paymentDays: z.number().int().min(1).max(90),
  // { "starter": { "1": "<amount>", "12": "<amount>" } }, number of months as key.
  plans: z.partialRecord(z.enum(planNames), z.partialRecord(z.enum(['1', '3', '6', '12']), amount)),
}).strict();

export type Price = { plan: PlanName; months: number; amountMinor: bigint };
export type PriceList = { currency: 'GNF'; paymentDays: number; prices: Price[] };

/**
 * Prices are a commercial decision and live in BILLING_PRICES_JSON only. There is no
 * default: without this variable nothing can be ordered. An unreadable value stops
 * orders instead of falling back on a guess.
 */
export function readPriceList(value = process.env.BILLING_PRICES_JSON): PriceList | null {
  if (!value?.trim()) return null;
  let parsed: z.infer<typeof schema>;
  try { parsed = schema.parse(JSON.parse(value)); } catch { throw new Error('BILLING_PRICES_JSON is not valid'); }
  const prices = Object.entries(parsed.plans).flatMap(([plan, terms]) =>
    Object.entries(terms ?? {}).map(([months, amountMinor]) => ({ plan: plan as PlanName, months: Number(months), amountMinor: BigInt(amountMinor) })));
  return prices.length ? { currency: parsed.currency, paymentDays: parsed.paymentDays, prices } : null;
}
