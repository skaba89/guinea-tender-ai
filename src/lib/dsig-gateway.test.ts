/// <reference types="bun-types" />
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { daoAssistantEnabled, gatewayChat } from './dsig-gateway';

const names = ['DSIG_CHAT_URL', 'DSIG_CHAT_KEY', 'ENABLE_DAO_AI'] as const;
const before = names.map(name => process.env[name]);
beforeEach(() => { process.env.DSIG_CHAT_URL = 'http://gateway.invalid:8088'; process.env.DSIG_CHAT_KEY = 'k'.repeat(40); process.env.ENABLE_DAO_AI = 'true'; });
afterEach(() => names.forEach((name, index) => { const value = before[index]; if (value === undefined) delete process.env[name]; else process.env[name] = value; }));

const answer = { model: 'qwen3:0.6b', text: '1:A:O', request_id: 'r1', usage: { prompt_tokens: 12, completion_tokens: 5, duration_ms: 900 } };
const serve = (...responses: Response[]) => {
  const calls: { url: string; init: RequestInit }[] = [];
  return { calls, fetcher: (async (url: URL, init: RequestInit) => { calls.push({ url: String(url), init }); return responses.shift() ?? new Response(null, { status: 500 }); }) as unknown as typeof fetch };
};

test('sends only the two fields of the contract and reads the usage', async () => {
  const { calls, fetcher } = serve(Response.json(answer));
  expect(await gatewayChat('Bonjour', 64, { fetcher })).toMatchObject({ model: 'qwen3:0.6b', text: '1:A:O', promptTokens: 12, completionTokens: 5 });
  expect(calls[0].url).toBe('http://gateway.invalid:8088/v1/chat');
  expect(JSON.parse(String(calls[0].init.body))).toEqual({ prompt: 'Bonjour', max_tokens: 64 });
  expect(calls[0].init.redirect).toBe('error');
});

test('waits for the minimum interval, and gives up when the machine is busy', async () => {
  const waits: number[] = [], pause = async (ms: number) => { waits.push(ms); };
  const limited = (seconds: string) => new Response('{}', { status: 429, headers: { 'retry-after': seconds } });
  expect((await gatewayChat('a', 8, { pause, fetcher: serve(limited('5'), Response.json(answer)).fetcher })).text).toBe('1:A:O');
  expect(waits).toEqual([5000]);
  await expect(gatewayChat('a', 8, { pause, fetcher: serve(limited('60')).fetcher })).rejects.toMatchObject({ code: 'busy' });
});

test('failures have a stable code and a wrong configuration switches the assistant off', async () => {
  await expect(gatewayChat('a', 8, { fetcher: serve(new Response('{}', { status: 503 })).fetcher })).rejects.toMatchObject({ code: 'unavailable' });
  await expect(gatewayChat('a', 8, { fetcher: serve(Response.json({ choices: [] })).fetcher })).rejects.toMatchObject({ code: 'invalid_answer' });
  expect(daoAssistantEnabled()).toBe(true);
  process.env.DSIG_CHAT_URL = 'http://user:pass@gateway.invalid';
  expect(daoAssistantEnabled()).toBe(false);
  await expect(gatewayChat('a', 8)).rejects.toMatchObject({ code: 'not_configured' });
});
