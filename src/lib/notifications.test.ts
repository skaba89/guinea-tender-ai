/// <reference types="bun-types" />
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { createCompany, createNotice, createUser, openTestDatabase } from '../test-support/database';
import { chooseNotification, getNotificationSettings } from './notification-preferences';
import { planNotifications, reachedThreshold } from './notification-planner';
import { whatsappTransport, type NotificationTransport, type OutgoingMessage, type SendResult } from './notification-transport';
import { deliverNotifications } from './notification-worker';

const DAY = 86400000, appOrigin = 'https://tender.example.invalid';
const day = (offset: number) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let ids: { companyId: string; owner: string; viewer: string; outsider: string };

beforeAll(async () => { database = await openTestDatabase(); }, 60000);
afterAll(() => database.close());
beforeEach(async () => {
  process.env.NOTIFICATION_EMAIL_ENABLED = 'true';
  const [owner, viewer, outsider] = await Promise.all(['Proprietaire', 'Lecteur', 'Etranger'].map(name => createUser(database.admin, name)));
  const company = await createCompany(database.admin, { [owner.id]: 'owner', [viewer.id]: 'viewer' });
  ids = { companyId: company.id, owner: owner.id, viewer: viewer.id, outsider: outsider.id };
});
// The worker handles every company: each test leaves nothing behind for the next one.
afterEach(async () => {
  delete process.env.NOTIFICATION_EMAIL_ENABLED;
  await database.admin.notification.deleteMany({ where: { companyId: ids.companyId } });
  await database.admin.notificationPreference.deleteMany({ where: { companyId: ids.companyId } });
});

function recorder(answers: SendResult[] = []) {
  const sent: OutgoingMessage[] = [];
  const transport: NotificationTransport = { channel: 'email', close: () => undefined, send: async message => { sent.push(message); return answers[sent.length - 1] ?? { ok: true, providerMessageId: 'p', status: null }; } };
  return { sent, transport };
}
const consent = (template: 'document_expiring' | 'internal_deadline' | 'deadline_reminder' | 'new_opportunity', enabled = true, userId = ids.owner) =>
  chooseNotification(database.db, userId, { companyId: ids.companyId, channel: 'email', template, enabled });
const expiringDocument = (label = 'Attestation fiscale', expiresOn = day(5)) =>
  database.admin.vaultDocument.create({ data: { companyId: ids.companyId, kind: 'attestation_fiscale', label, expiresOn, createdBy: ids.owner } });
const rows = () => database.admin.notification.findMany({ where: { companyId: ids.companyId }, include: { history: { orderBy: { attempt: 'asc' } } } });

test('only the tightest reached threshold is announced', () => {
  expect([40, 30, 12, 5, 0, -1].map(days => reachedThreshold(days, [30, 15, 7, 0]))).toEqual([null, 30, 15, 7, 0, null]);
});

test('without consent, or without an enabled channel, nothing is planned', async () => {
  await expiringDocument();
  expect((await planNotifications(database.worker)).created).toBe(0);
  await consent('document_expiring');
  delete process.env.NOTIFICATION_EMAIL_ENABLED;
  expect((await planNotifications(database.worker)).created).toBe(0);
});

test('preferences are personal and follow the role', async () => {
  await expect(getNotificationSettings(database.db, ids.outsider, ids.companyId)).rejects.toThrow('Forbidden');
  await expect(consent('document_expiring', true, ids.viewer)).rejects.toThrow('rôle');
  expect((await getNotificationSettings(database.db, ids.viewer, ids.companyId)).templates).not.toContain('document_expiring');
  await expect(chooseNotification(database.db, ids.owner, { companyId: ids.companyId, channel: 'whatsapp', template: 'internal_deadline', enabled: true })).rejects.toThrow('WhatsApp');
  await consent('document_expiring');
  expect((await getNotificationSettings(database.db, ids.viewer, ids.companyId)).enabled).toEqual([]);
});

test('two planners and two workers at the same instant send one message', async () => {
  await expiringDocument();
  await consent('document_expiring');
  await Promise.all([planNotifications(database.worker), planNotifications(database.worker)]);
  expect((await rows()).length).toBe(1);
  const { sent, transport } = recorder();
  await Promise.all([deliverNotifications(database.worker, [transport], { appOrigin }), deliverNotifications(database.worker, [transport], { appOrigin })]);
  expect(sent.length).toBe(1);
  expect(sent[0].text).toContain(`${appOrigin}/workspace/vault`);
  expect((await rows())[0]).toMatchObject({ status: 'sent', attempts: 1, history: [{ outcome: 'accepted_by_provider' }] });
  await planNotifications(database.worker);
  expect((await rows()).length).toBe(1);
});

test('transient errors are retried later and later, then given up', async () => {
  await expiringDocument();
  await consent('document_expiring');
  await planNotifications(database.worker);
  const busy: SendResult = { ok: false, transient: true, errorCode: 'smtp_451', status: 451 };
  const { sent, transport } = recorder([busy, busy, busy, busy, busy]);
  let clock = Date.now() + 1000;
  const delays: number[] = [];
  for (let pass = 0; pass < 5; pass += 1) {
    await deliverNotifications(database.worker, [transport], { appOrigin, now: () => new Date(clock) });
    const [row] = await rows();
    if (row.status === 'pending') delays.push(Math.round((row.scheduledFor.getTime() - clock) / 1000));
    // Not due yet: an immediate second pass sends nothing.
    await deliverNotifications(database.worker, [transport], { appOrigin, now: () => new Date(clock) });
    clock = row.scheduledFor.getTime() + 1;
  }
  expect(delays).toEqual([30, 60, 120, 240]);
  expect(sent.length).toBe(5);
  expect((await rows())[0]).toMatchObject({ status: 'failed', attempts: 5 });
  expect((await rows())[0].history.map(item => item.outcome)).toEqual(['retry_scheduled', 'retry_scheduled', 'retry_scheduled', 'retry_scheduled', 'failed']);
});

test('a permanent refusal is not retried', async () => {
  await expiringDocument();
  await consent('document_expiring');
  await planNotifications(database.worker);
  const { sent, transport } = recorder([{ ok: false, transient: false, errorCode: 'smtp_550', status: 550 }]);
  await deliverNotifications(database.worker, [transport], { appOrigin });
  expect(sent.length).toBe(1);
  expect((await rows())[0]).toMatchObject({ status: 'failed', history: [{ outcome: 'failed', errorCode: 'smtp_550' }] });
});

test('a worker that died is replaced after its lease, and its late answer is ignored', async () => {
  await expiringDocument();
  await consent('document_expiring');
  await planNotifications(database.worker);
  let release = () => {}, started = () => {};
  const blocked = new Promise<void>(resolve => { release = resolve; }), inside = new Promise<void>(resolve => { started = resolve; });
  const stuck: NotificationTransport = { channel: 'email', close: () => undefined, send: async () => { started(); await blocked; return { ok: true, providerMessageId: 'tard', status: null }; } };
  const first = deliverNotifications(database.worker, [stuck], { appOrigin, limit: 1 });
  await inside;
  const { sent, transport } = recorder();
  await deliverNotifications(database.worker, [transport], { appOrigin });
  expect(sent.length).toBe(0);
  await deliverNotifications(database.worker, [transport], { appOrigin, now: () => new Date(Date.now() + 3 * 60000) });
  expect(sent.length).toBe(1);
  release();
  expect((await first).sent).toBe(0);
  expect((await rows())[0]).toMatchObject({ status: 'sent', providerMessageId: 'p', attempts: 2 });
});

test('withdrawn consent, lost access and a past deadline cancel what was waiting', async () => {
  await expiringDocument();
  await consent('document_expiring');
  await planNotifications(database.worker);
  await consent('document_expiring', false);
  const { sent, transport } = recorder();
  await deliverNotifications(database.worker, [transport], { appOrigin });
  expect((await rows())[0]).toMatchObject({ status: 'cancelled', history: [{ errorCode: 'consent_withdrawn' }] });

  await consent('document_expiring');
  await expiringDocument('RCCM');
  await planNotifications(database.worker);
  await database.admin.companyMembership.update({ where: { companyId_userId: { companyId: ids.companyId, userId: ids.owner } }, data: { role: 'viewer' } });
  await deliverNotifications(database.worker, [transport], { appOrigin });
  expect((await rows()).map(row => row.history[0].errorCode).sort()).toEqual(['access_withdrawn', 'consent_withdrawn']);
  expect(sent.length).toBe(0);
});

test('bids: official deadline, internal date and tasks reach the right person', async () => {
  const notice = await createNotice(database.admin, { deadlineAt: new Date(Date.now() + 2.5 * DAY).toISOString() });
  const draft = await database.admin.bidDraft.create({ data: { companyId: ids.companyId, observationId: notice.id, title: 'Offre', createdBy: ids.owner, internalDueOn: day(1), responsibleId: ids.viewer } });
  await database.admin.bidTask.create({ data: { companyId: ids.companyId, bidDraftId: draft.id, title: 'Planning', assigneeId: ids.owner, dueOn: day(0), createdBy: ids.owner } });
  await database.admin.bidTask.create({ data: { companyId: ids.companyId, bidDraftId: draft.id, title: 'Deja faite', assigneeId: ids.owner, dueOn: day(0), status: 'done', createdBy: ids.owner } });
  await consent('deadline_reminder');
  await consent('internal_deadline');
  await consent('internal_deadline', true, ids.viewer);
  await planNotifications(database.worker);
  const subjects = async (userId: string) => (await rows()).filter(row => row.userId === userId).map(row => JSON.parse(row.payloadJson).subject as string).sort();
  const owner = await subjects(ids.owner);
  expect(owner.length).toBe(2);
  expect(owner[0]).toStartWith('Date limite le');
  expect(owner[1]).toBe('Tâche à terminer aujourd’hui : Planning');
  expect(await subjects(ids.viewer)).toEqual(['Échéance interne demain : Offre']);
});

test('new opportunities: one digest, only relevant notices collected after consent', async () => {
  await createNotice(database.admin);
  await consent('new_opportunity');
  await planNotifications(database.worker);
  expect((await rows()).length).toBe(0);
  const title = `Fourniture informatique ${randomUUID()}`;
  await createNotice(database.admin, { title });
  await createNotice(database.admin, { title: 'Construction de route' });
  expect(await planNotifications(database.worker)).toEqual({ created: 1, failures: [] });
  expect(await planNotifications(database.worker)).toEqual({ created: 0, failures: [] });
  const digests = await rows();
  expect(digests.length).toBe(1);
  expect(JSON.parse(digests[0].payloadJson).lines[0]).toBe(title);
  expect(digests[0].payloadJson).not.toContain('Construction');
});

// A local stand-in for the WhatsApp Cloud API: it checks the shape of our requests,
// not the behaviour of the real service.
test('WhatsApp transport against a fake local server', async () => {
  const requests: { path: string; authorization: string | null; body: Record<string, unknown> }[] = [];
  const answers = [Response.json({ messages: [{ id: 'wamid.test' }] }), Response.json({ error: { code: 130429 } }, { status: 429, headers: { 'retry-after': '90' } }), Response.json({ error: { code: 131026 } }, { status: 400 })];
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: async request => {
    requests.push({ path: new URL(request.url).pathname, authorization: request.headers.get('authorization'), body: await request.json() as Record<string, unknown> });
    return answers[requests.length - 1];
  } });
  Object.assign(process.env, { WHATSAPP_API_BASE: `http://127.0.0.1:${server.port}/v0`, WHATSAPP_PHONE_NUMBER_ID: '123', WHATSAPP_ACCESS_TOKEN: 'jeton-factice', WHATSAPP_TEMPLATES_JSON: '{"document_expiring":{"name":"piece_expire","language":"fr"}}' });
  try {
    const transport = whatsappTransport();
    const message = { id: 'n', template: 'document_expiring', to: '+224620000000', subject: 'Pièce\nà renouveler', text: '', url: 'https://example.invalid/x' };
    expect(await transport.send(message)).toEqual({ ok: true, providerMessageId: 'wamid.test', status: 200 });
    expect(await transport.send(message)).toEqual({ ok: false, transient: true, errorCode: 'whatsapp_130429', status: 429, retryAfterSeconds: 90 });
    expect(await transport.send(message)).toEqual({ ok: false, transient: false, errorCode: 'whatsapp_131026', status: 400 });
    expect(await transport.send({ ...message, template: 'new_opportunity' })).toMatchObject({ ok: false, transient: false, errorCode: 'template_not_configured' });
    expect(requests.length).toBe(3);
    expect(requests[0]).toMatchObject({ path: '/v0/123/messages', authorization: 'Bearer jeton-factice', body: { messaging_product: 'whatsapp', to: '+224620000000', type: 'template' } });
    expect(JSON.stringify(requests[0].body)).toContain('Pièce à renouveler');
    process.env.WHATSAPP_API_BASE = 'http://graph.example.invalid';
    expect(() => whatsappTransport()).toThrow('https');
  } finally {
    server.stop(true);
    for (const name of ['WHATSAPP_API_BASE', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_TEMPLATES_JSON']) delete process.env[name];
  }
});
