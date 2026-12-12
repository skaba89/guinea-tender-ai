import { db } from '@/lib/db';
import { receivePaymentEvent } from '@/lib/payment-intake';
import { sandboxProvider } from '@/lib/payment-provider';

export const dynamic = 'force-dynamic';
const MAX_BYTES = 8192;
const answer = (status: number) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });

async function boundedText(request: Request) {
  if (!request.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// Called by a machine, without a session: the signature is the authorization.
// The raw body is verified before it is parsed, and only a received event is stored.
export async function POST(request: Request) {
  const provider = sandboxProvider();
  if (!provider) return answer(503);
  const body = await boundedText(request);
  if (body === null) return answer(413);
  const event = provider.verify(request.headers, body, new Date());
  if (!event) return answer(401);
  try { await receivePaymentEvent(db, provider.name, event); } catch { return answer(500); }
  return answer(202);
}
