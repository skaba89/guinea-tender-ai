import { z } from 'zod';
import { readBoundedJson } from './bounded-json';

// Text generation through the DSIG AI Gateway (POST /v1/chat), which only serves local
// Ollama models. Contract: prompt of 6000 characters at most, 256 tokens of answer,
// one inference at a time and at least 5 seconds between two calls of the same key.

export const MAX_PROMPT = 6_000;
export const MAX_ANSWER_TOKENS = 256;
const answerSchema = z.object({
  model: z.string().min(1).max(64),
  text: z.string().max(16_000),
  request_id: z.string().max(64).nullish(),
  usage: z.object({ prompt_tokens: z.number().nullish(), completion_tokens: z.number().nullish(), duration_ms: z.number().nullish() }).nullish(),
});
export type GatewayAnswer = { model: string; text: string; requestId: string | null; promptTokens: number; completionTokens: number; elapsedMs: number };

export class GatewayError extends Error {
  constructor(readonly code: 'not_configured' | 'unavailable' | 'busy' | 'timeout' | 'invalid_answer') { super(code); this.name = 'GatewayError'; }
}

function endpoint() {
  const key = process.env.DSIG_CHAT_KEY ?? '';
  try {
    const url = new URL(process.env.DSIG_CHAT_URL ?? '');
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash || key.length < 32 || /\s/.test(key)) return null;
    url.pathname = '/v1/chat';
    return { url, key };
  } catch { return null; }
}
/** The operator switches the assistant on; a wrong address or key also counts as off. */
export const daoAssistantEnabled = () => process.env.ENABLE_DAO_AI === 'true' && endpoint() !== null;

type Options = { fetcher?: typeof fetch; pause?: (ms: number) => Promise<void> };

export async function gatewayChat(prompt: string, maxTokens: number, options: Options = {}): Promise<GatewayAnswer> {
  const target = endpoint();
  if (!target) throw new GatewayError('not_configured');
  if (prompt.length > MAX_PROMPT || maxTokens > MAX_ANSWER_TOKENS) throw new Error('Gateway request too large');
  const pause = options.pause ?? (ms => new Promise<void>(resolve => setTimeout(resolve, ms)));
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    let response: Response;
    try {
      response = await (options.fetcher ?? fetch)(target.url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${target.key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ prompt, max_tokens: maxTokens }),
        redirect: 'error', cache: 'no-store',
        // The Gateway gives up after 180 s of inference and 30 s of waiting.
        signal: AbortSignal.timeout(215_000),
      });
    } catch (error) { throw new GatewayError(error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'unavailable'); }
    if (response.status === 429) {
      await response.body?.cancel();
      // A short wait is the minimum interval between two calls; a longer one means the machine is busy.
      const wait = Number(response.headers.get('retry-after'));
      if (attempt < 3 && wait > 0 && wait <= 10) { await pause(wait * 1000); continue; }
      throw new GatewayError('busy');
    }
    if (!response.ok) { await response.body?.cancel(); throw new GatewayError('unavailable'); }
    try {
      const answer = answerSchema.parse(await readBoundedJson(response, 65_536));
      return {
        model: answer.model, text: answer.text, requestId: answer.request_id ?? null, elapsedMs: Date.now() - started,
        promptTokens: answer.usage?.prompt_tokens ?? 0, completionTokens: answer.usage?.completion_tokens ?? 0,
      };
    } catch { throw new GatewayError('invalid_answer'); }
  }
}
