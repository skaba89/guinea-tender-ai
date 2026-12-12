import { createHmac, createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const id = z.string().regex(/^[\w.:-]{1,150}$/);
const eventSchema = z.object({
  eventId: id,
  providerReference: id,
  currency: z.string().regex(/^[A-Z]{3}$/),
  // A decimal string: amounts never go through a floating point number.
  amountMinor: z.string().regex(/^\d{1,18}$/),
  status: z.enum(['pending', 'succeeded', 'failed']),
}).strict();
export type ProviderEvent = z.infer<typeof eventSchema>;

/**
 * What a payment provider must supply. `verify` returns null for anything that is
 * not provably from the provider: the caller stores nothing in that case.
 */
export type PaymentProvider = {
  name: string;
  newReference(): string;
  verify(headers: Headers, body: string, now: Date): ProviderEvent | null;
};

const MAX_AGE_SECONDS = 300;

/**
 * The sandbox exists only on a machine that serves itself. Any public address, so
 * any production, refuses it whatever the other variables say.
 */
export function sandboxAllowed() {
  if (process.env.PAYMENT_SANDBOX_ENABLED !== 'true') return false;
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(process.env.APP_ORIGIN ?? '').hostname); } catch { return false; }
}

function sandboxSecret() {
  const secret = process.env.PAYMENT_SANDBOX_SECRET_HEX ?? '';
  if (!/^[a-fA-F0-9]{64}$/.test(secret)) throw new Error('PAYMENT_SANDBOX_SECRET_HEX must be 32 bytes in hexadecimal');
  return Buffer.from(secret, 'hex');
}

export const signSandbox = (timestamp: string, body: string) => createHmac('sha256', sandboxSecret()).update(`${timestamp}.${body}`).digest('hex');

/** A local stand-in. Its messages are ours: they describe no real provider. */
export function sandboxProvider(): PaymentProvider | null {
  if (!sandboxAllowed()) return null;
  sandboxSecret();
  return {
    name: 'sandbox',
    newReference: () => `sandbox-${randomUUID()}`,
    verify(headers, body, now) {
      const timestamp = headers.get('x-sandbox-timestamp') ?? '', signature = headers.get('x-sandbox-signature') ?? '';
      if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return null;
      if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > MAX_AGE_SECONDS) return null;
      if (!timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(signSandbox(timestamp, body), 'hex'))) return null;
      try { return eventSchema.parse(JSON.parse(body)); } catch { return null; }
    },
  };
}

export const fingerprintOf = (event: ProviderEvent) =>
  createHash('sha256').update(JSON.stringify([event.eventId, event.providerReference, event.currency, event.amountMinor, event.status])).digest('hex');
