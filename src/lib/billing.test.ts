/// <reference types="bun-types" />
import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import { createCompany, createUser, openTestDatabase } from '../test-support/database';
import { getBilling, requestRenewal } from './billing';
import { readPriceList } from './billing-prices';

// Arbitrary figures for the tests: they are not a price proposal.
const prices = JSON.stringify({ currency: 'GNF', paymentDays: 10, plans: { starter: { 1: '9007199254740', 12: '7' }, business: { 1: '11' }, enterprise: { 1: '13' } } });
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let ids: { companyId: string; owner: string; member: string; outsider: string };

beforeAll(async () => {
  database = await openTestDatabase();
  const [owner, member, outsider] = await Promise.all(['Proprietaire', 'Membre', 'Etranger'].map(name => createUser(database.admin, name)));
  const company = await createCompany(database.admin, { [owner.id]: 'owner', [member.id]: 'member' });
  ids = { companyId: company.id, owner: owner.id, member: member.id, outsider: outsider.id };
}, 60000);
afterEach(() => { delete process.env.BILLING_PRICES_JSON; });
afterAll(() => database.close());

test('no price exists outside the configuration', async () => {
  expect(readPriceList('')).toBeNull();
  expect((await getBilling(database.db, ids.owner, ids.companyId)).prices).toBeNull();
  await expect(requestRenewal(database.db, ids.owner, { companyId: ids.companyId, plan: 'starter', months: 1 })).rejects.toThrow('Aucun tarif');
  for (const invalid of ['{', '{"currency":"USD","paymentDays":1,"plans":{}}', prices.replace('"7"', '7.5'), prices.replace('"7"', '"-7"'), prices.replace('"7"', '"0"')]) expect(() => readPriceList(invalid)).toThrow();
});

test('only an owner sees invoices and asks for a renewal', async () => {
  process.env.BILLING_PRICES_JSON = prices;
  for (const user of [ids.member, ids.outsider]) {
    await expect(getBilling(database.db, user, ids.companyId)).rejects.toThrow('Forbidden');
    await expect(requestRenewal(database.db, user, { companyId: ids.companyId, plan: 'starter', months: 1 })).rejects.toThrow('Forbidden');
  }
});

test('a double click opens one invoice, at the configured price, without touching the subscription', async () => {
  process.env.BILLING_PRICES_JSON = prices;
  const input = { companyId: ids.companyId, plan: 'starter' as const, months: 1 };
  const results = await Promise.allSettled([requestRenewal(database.db, ids.owner, input), requestRenewal(database.db, ids.owner, input)]);
  expect(results.filter(result => result.status === 'fulfilled').length).toBe(1);
  const { invoices } = await getBilling(database.db, ids.owner, ids.companyId);
  expect(invoices.map(invoice => [invoice.status, invoice.amountMinor])).toEqual([['open', BigInt('9007199254740')]]);
  expect(await database.admin.companySubscription.count({ where: { companyId: ids.companyId } })).toBe(0);
  expect(await database.admin.auditEvent.count({ where: { companyId: ids.companyId, action: 'invoice.created' } })).toBe(1);
  await expect(requestRenewal(database.db, ids.owner, { ...input, months: 3 })).rejects.toThrow('Aucun tarif');
  // Past its due date, an unpaid invoice no longer blocks a new request.
  const later = new Date(Date.now() + 11 * 86400000);
  expect((await requestRenewal(database.db, ids.owner, input, later)).status).toBe('open');
});

test('a suspended subscription, or another running plan, is settled with a person', async () => {
  process.env.BILLING_PRICES_JSON = prices;
  const validUntil = new Date(Date.now() + 86400000), where = { companyId: ids.companyId };
  await database.admin.companySubscription.create({ data: { ...where, plan: 'starter', status: 'active', validUntil } });
  await expect(requestRenewal(database.db, ids.owner, { ...where, plan: 'business', months: 1 })).rejects.toThrow('changement de formule');
  await database.admin.companySubscription.update({ where, data: { status: 'suspended' } });
  await expect(requestRenewal(database.db, ids.owner, { ...where, plan: 'starter', months: 12 })).rejects.toThrow('suspendu');
  await database.admin.companySubscription.delete({ where });
});
