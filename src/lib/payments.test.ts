/// <reference types="bun-types" />
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createCompany, createUser, openTestDatabase } from '../test-support/database';
import { POST as callback } from '../app/api/billing/callback/sandbox/route';
import { requestRenewal } from './billing';
import { receivePaymentEvent, startPayment } from './payment-intake';
import { sandboxProvider, signSandbox, type ProviderEvent } from './payment-provider';
import { withTenant } from './tenant-scope';
import { expireBilling, reconcilePayments } from './payment-reconciliation';
import { addMonths, confirmPayment, listPayments, refusePayment } from './payment-review';

const DAY = 86400000;
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let ids: { companyId: string; owner: string };

beforeAll(async () => {
  // Arbitrary figures for the tests: they are not a price proposal.
  process.env.BILLING_PRICES_JSON = JSON.stringify({ currency: 'GNF', paymentDays: 10, plans: { starter: { 1: '1000', 3: '2500' }, business: { 1: '9007199254740993' } } });
  Object.assign(process.env, { PAYMENT_SANDBOX_ENABLED: 'true', PAYMENT_SANDBOX_SECRET_HEX: 'ab'.repeat(32), APP_ORIGIN: 'http://localhost:3000' });
  database = await openTestDatabase();
}, 60000);
afterAll(async () => {
  for (const name of ['BILLING_PRICES_JSON', 'PAYMENT_SANDBOX_ENABLED', 'PAYMENT_SANDBOX_SECRET_HEX', 'APP_ORIGIN']) delete process.env[name];
  await database.close();
});
beforeEach(async () => {
  const owner = await createUser(database.admin, 'Proprietaire');
  ids = { companyId: (await createCompany(database.admin, { [owner.id]: 'owner' })).id, owner: owner.id };
});

async function pay(plan: 'starter' | 'business' = 'starter', months = 1) {
  const invoice = await requestRenewal(database.db, ids.owner, { companyId: ids.companyId, plan, months });
  const transaction = await startPayment(database.db, ids.owner, { companyId: ids.companyId, invoiceId: invoice.id }, sandboxProvider()!);
  const event = (change: Partial<ProviderEvent> = {}): ProviderEvent => ({ eventId: randomUUID(), providerReference: transaction.providerReference, currency: 'GNF', amountMinor: invoice.amountMinor.toString(), status: 'succeeded', ...change });
  const state = async () => ({
    invoice: (await database.admin.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status,
    transaction: (await database.admin.paymentTransaction.findUniqueOrThrow({ where: { id: transaction.id } })).status,
  });
  const decision = { paymentId: transaction.id, operator: 'Operatrice Test', reason: 'Vu sur le releve' };
  return { invoice, event, state, decision };
}
const reconcile = () => reconcilePayments(database.worker);
const refusalOf = async (attempt: Promise<unknown>) => { try { await attempt; return 'accepted'; } catch (error) { return (error as Error).message; } };
const receive = (event: ProviderEvent) => receivePaymentEvent(database.db, 'sandbox', event);
const subscription = () => database.admin.companySubscription.findUnique({ where: { companyId: ids.companyId } });

test('months keep the day, or stop at the end of a shorter month', () => {
  expect(addMonths(new Date('2027-01-31T10:00:00Z'), 1).toISOString()).toBe('2027-02-28T10:00:00.000Z');
  expect(addMonths(new Date('2026-12-12T00:00:00Z'), 3).toISOString()).toBe('2027-03-12T00:00:00.000Z');
});

test('the sandbox is refused on any public address', () => {
  for (const origin of ['https://tender.example.invalid', 'https://localhost.example.invalid', '']) { process.env.APP_ORIGIN = origin; expect(sandboxProvider()).toBeNull(); }
  process.env.APP_ORIGIN = 'http://localhost:3000';
  expect(sandboxProvider()).not.toBeNull();
});

test('the callback stores an event only with a fresh and exact signature', async () => {
  const { event } = await pay();
  const body = JSON.stringify(event()), now = String(Math.floor(Date.now() / 1000)), old = String(Number(now) - 600);
  const send = (timestamp: string, signature: string, text = body) => callback(new Request('http://localhost:3000/api/billing/callback/sandbox', { method: 'POST', headers: { 'x-sandbox-timestamp': timestamp, 'x-sandbox-signature': signature }, body: text }));
  const stored = () => database.admin.paymentEvent.count({ where: { providerReference: event().providerReference } });
  expect((await send(now, '0'.repeat(64))).status).toBe(401);
  expect((await send(old, signSandbox(old, body))).status).toBe(401);
  expect((await send(now, signSandbox(now, body), body.replace('succeeded', 'failed'))).status).toBe(401);
  const float = body.replace(/"amountMinor":"(\d+)"/, '"amountMinor":$1');
  expect((await send(now, signSandbox(now, float), float)).status).toBe(401);
  expect((await send(now, signSandbox(now, 'x'.repeat(9000)), 'x'.repeat(9000))).status).toBe(413);
  expect(await stored()).toBe(0);
});

test('an exact payment waits for a person, and activates once when confirmed', async () => {
  const { event, state, decision } = await pay(), success = event();
  await receive(success);
  await Promise.all([receive(success), receive(success)]);
  await receive({ ...success, eventId: randomUUID() });
  await Promise.all([reconcile(), reconcile()]);
  expect(await state()).toEqual({ invoice: 'open', transaction: 'to_confirm' });
  expect(await subscription()).toBeNull();
  const outcomes = await database.admin.paymentEvent.findMany({ where: { providerReference: success.providerReference }, select: { outcome: true } });
  expect(outcomes.map(row => row.outcome).sort()).toEqual(['duplicate', 'duplicate', 'to_confirm']);
  const listed = (await listPayments(database.worker)).payments.find(payment => payment.id === decision.paymentId)!;
  expect(listed).toMatchObject({ status: 'to_confirm', amountMinor: BigInt(1000) });
  expect(listed.events).toHaveLength(3);

  const attempts = await Promise.all([refusalOf(confirmPayment(database.worker, decision)), refusalOf(confirmPayment(database.worker, { ...decision, operator: 'Autre' }))]);
  expect(attempts.filter(result => result === 'accepted')).toHaveLength(1);
  expect(await state()).toEqual({ invoice: 'paid', transaction: 'succeeded' });
  const active = (await subscription())!;
  expect(active).toMatchObject({ plan: 'starter', status: 'active' });
  expect(Math.abs(active.validUntil.getTime() - addMonths(new Date(), 1).getTime())).toBeLessThan(60000);
  const audit = await database.admin.auditEvent.findMany({ where: { companyId: ids.companyId, action: { in: ['payment.confirmed', 'subscription.activated'] } } });
  expect(audit).toHaveLength(2);
  expect(audit.every(row => row.actorId.startsWith('operator:'))).toBe(true);
  expect(JSON.parse(audit.find(row => row.action === 'payment.confirmed')!.detailsJson)).toMatchObject({ reason: decision.reason, previous: 'to_confirm' });
});

test('a decision needs a named operator and a reason', async () => {
  const { event, state, decision } = await pay();
  await receive(event());
  await reconcile();
  expect(await refusalOf(confirmPayment(database.worker, { ...decision, operator: ' ' }))).toContain('operator');
  expect(await refusalOf(refusePayment(database.worker, { ...decision, reason: 'ok' }))).toContain('reason');
  expect(await state()).toEqual({ invoice: 'open', transaction: 'to_confirm' });
});

test('a refused payment changes nothing, cannot be confirmed later, and frees the invoice', async () => {
  const { invoice, event, state, decision } = await pay(), again = () => startPayment(database.db, ids.owner, { companyId: ids.companyId, invoiceId: invoice.id }, sandboxProvider()!);
  await receive(event());
  await reconcile();
  expect(await refusalOf(again())).toContain('déjà en cours');
  await refusePayment(database.worker, decision);
  expect(await state()).toEqual({ invoice: 'open', transaction: 'refused' });
  expect(await subscription()).toBeNull();
  expect(await refusalOf(confirmPayment(database.worker, decision))).toContain('refused');
  const trace = await database.admin.auditEvent.findFirstOrThrow({ where: { companyId: ids.companyId, action: 'payment.refused' } });
  expect(trace.actorId).toBe('operator:Operatrice Test');
  expect((await again()).status).toBe('initiated');
});

test('a contradiction received before the decision stops a plain confirmation', async () => {
  const { event, state, decision } = await pay(), success = event();
  await receive(success);
  await reconcile();
  await receive({ ...success, status: 'failed' });
  expect(await refusalOf(confirmPayment(database.worker, decision))).toContain('run the payment worker');
  expect(await reconcile()).toEqual({ contradiction: 1 });
  expect(await state()).toEqual({ invoice: 'open', transaction: 'review' });
  expect(await refusalOf(confirmPayment(database.worker, decision))).toContain('--examined');
  expect(await subscription()).toBeNull();
  await confirmPayment(database.worker, { ...decision, examined: true });
  expect((await subscription())!.status).toBe('active');
  // After the decision, a contradiction is listed and takes nothing back.
  await receive(event({ status: 'failed' }));
  expect(await reconcile()).toEqual({ contradiction: 1 });
  expect(await state()).toEqual({ invoice: 'paid', transaction: 'succeeded' });
  expect((await listPayments(database.worker)).signals.some(signal => signal.providerReference === success.providerReference)).toBe(true);
});

test('an event that names another payment under the same id discredits both', async () => {
  const one = await pay('starter', 1), three = await pay('starter', 3), success = one.event();
  await receive(success);
  await reconcile();
  await receive({ ...three.event(), eventId: success.eventId });
  expect(await reconcile()).toEqual({ contradiction: 1 });
  expect((await one.state()).transaction).toBe('review');
  expect((await three.state()).transaction).toBe('review');
});

test('two invoices confirmed at once add up', async () => {
  const one = await pay('starter', 1), three = await pay('starter', 3);
  await receive(one.event());
  await receive(three.event());
  await Promise.all([reconcile(), reconcile()]);
  await Promise.all([confirmPayment(database.worker, one.decision), confirmPayment(database.worker, three.decision)]);
  expect(Math.abs((await subscription())!.validUntil.getTime() - addMonths(new Date(), 4).getTime())).toBeLessThan(4 * DAY);
});

test('a wrong amount, currency or reference activates nothing', async () => {
  // One unit away, beyond the precision of floating point numbers.
  const large = await pay('business');
  await receive(large.event({ amountMinor: '9007199254740992' }));
  const currency = await pay('starter');
  await receive(currency.event({ currency: 'USD' }));
  await receive(currency.event({ providerReference: `inconnue-${randomUUID()}` }));
  expect(await reconcilePayments(database.worker)).toEqual({ mismatch: 2, unknown_reference: 1 });
  expect(await large.state()).toEqual({ invoice: 'open', transaction: 'review' });
  expect(await refusalOf(confirmPayment(database.worker, { ...large.decision, examined: true }))).toContain('No verified event');
  expect(await subscription()).toBeNull();
});

test('contradictory announcements go to a person', async () => {
  const same = await pay(), first = same.event({ status: 'pending' });
  await receive(first);
  await receive({ ...first, status: 'succeeded' });
  expect(await reconcilePayments(database.worker)).toEqual({ contradiction: 2 });
  expect(await same.state()).toEqual({ invoice: 'open', transaction: 'review' });

  const later = await pay('starter', 3);
  await receive(later.event({ status: 'failed' }));
  await reconcilePayments(database.worker);
  expect(await later.state()).toEqual({ invoice: 'open', transaction: 'failed' });
  await receive(later.event());
  expect(await reconcilePayments(database.worker)).toEqual({ contradiction: 1 });
  expect(await later.state()).toEqual({ invoice: 'open', transaction: 'review' });
  expect(await subscription()).toBeNull();
});

test('a success contradicted by another amount under the same event id activates nothing', async () => {
  const { event, state } = await pay(), success = event();
  await receive(success);
  await receive({ ...success, amountMinor: '999' });
  expect(await reconcilePayments(database.worker)).toEqual({ contradiction: 2 });
  expect(await state()).toEqual({ invoice: 'open', transaction: 'review' });
  expect(await subscription()).toBeNull();
});

test('a pending payment changes nothing', async () => {
  const { event, state } = await pay();
  await receive(event({ status: 'pending' }));
  expect(await reconcilePayments(database.worker)).toEqual({ pending: 1 });
  expect(await state()).toEqual({ invoice: 'open', transaction: 'initiated' });
  expect(await subscription()).toBeNull();
});

test('a payment benefits only the company of its reference, and an event cannot name another', async () => {
  const other = await createCompany(database.admin, { [ids.owner]: 'owner' });
  const { event, decision } = await pay(), body = JSON.stringify({ ...event(), companyId: other.id }), now = String(Math.floor(Date.now() / 1000));
  const headers = new Headers({ 'x-sandbox-timestamp': now, 'x-sandbox-signature': signSandbox(now, body) });
  expect(sandboxProvider()!.verify(headers, body, new Date())).toBeNull();
  await receive(event());
  await reconcilePayments(database.worker);
  await confirmPayment(database.worker, decision);
  expect((await subscription())!.status).toBe('active');
  expect(await database.admin.companySubscription.count({ where: { companyId: other.id } })).toBe(0);
});

// Only meaningful with the restricted PostgreSQL roles.
test.skipIf(process.env.RLS_TEST_DISPOSABLE_DATABASE !== 'true')('the web server role can neither pay an invoice nor touch a subscription', async () => {
  const { invoice } = await pay(), { companyId } = ids;
  await expect(withTenant(database.db, ids.owner, companyId, 'billing:manage', tx => tx.invoice.update({ where: { id: invoice.id }, data: { status: 'paid' } }))).rejects.toThrow();
  await expect(withTenant(database.db, ids.owner, companyId, 'billing:manage', tx => tx.companySubscription.create({ data: { companyId, plan: 'starter', status: 'active', validUntil: new Date(Date.now() + DAY) } }))).rejects.toThrow();
  const forged = async () => { await database.db.paymentEvent.create({ data: { provider: 'sandbox', eventId: randomUUID(), fingerprint: 'f', providerReference: 'r', currency: 'GNF', amountMinor: 1, providerStatus: 'succeeded', outcome: 'activated' } }); };
  await expect(forged()).rejects.toThrow();
  expect(await subscription()).toBeNull();
});

test('a payment neither lifts a suspension nor overwrites another running plan', async () => {
  const suspended = await pay();
  await database.admin.companySubscription.create({ data: { companyId: ids.companyId, plan: 'starter', status: 'suspended', validUntil: new Date(Date.now() + DAY) } });
  await receive(suspended.event());
  expect(await reconcile()).toEqual({ to_confirm: 1 });
  expect(await refusalOf(confirmPayment(database.worker, suspended.decision))).toContain('suspended');
  await database.admin.companySubscription.update({ where: { companyId: ids.companyId }, data: { plan: 'business', status: 'active' } });
  expect(await refusalOf(confirmPayment(database.worker, suspended.decision))).toContain('another plan');
  expect(await subscription()).toMatchObject({ plan: 'business', status: 'active' });
  // The whole decision is rolled back: the payment is still waiting.
  expect(await suspended.state()).toEqual({ invoice: 'open', transaction: 'to_confirm' });
});

test('time closes unpaid invoices and ended subscriptions, and a late payment is honoured', async () => {
  const late = await pay();
  await database.admin.companySubscription.create({ data: { companyId: ids.companyId, plan: 'starter', status: 'active', validUntil: new Date(Date.now() + DAY) } });
  const after = new Date(Date.now() + 12 * DAY);
  expect((await expireBilling(database.worker, after)).invoices).toBeGreaterThan(0);
  expect((await subscription())!.status).toBe('expired');
  expect((await late.state()).invoice).toBe('expired');
  await receive(late.event());
  await reconcilePayments(database.worker, after);
  await confirmPayment(database.worker, late.decision, after);
  expect((await subscription())!).toMatchObject({ status: 'active', validUntil: addMonths(after, 1) });
});
