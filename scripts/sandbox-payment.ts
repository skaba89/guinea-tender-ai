// Plays the part of the sandbox provider: sends one signed event to a local server.
//   APP_ORIGIN=http://localhost:3000 PAYMENT_SANDBOX_ENABLED=true PAYMENT_SANDBOX_SECRET_HEX=... \
//     bun scripts/sandbox-payment.ts <reference> <amount> <pending|succeeded|failed> [event id]
// No money moves. Refused for any address other than this machine.
import { randomUUID } from 'node:crypto';
import { sandboxAllowed, signSandbox } from '../src/lib/payment-provider';

const [providerReference, amountMinor, status, eventId = randomUUID()] = process.argv.slice(2);
if (!sandboxAllowed()) throw new Error('The payment sandbox is not allowed here');
if (!providerReference || !amountMinor || !status) throw new Error('Usage: sandbox-payment.ts <reference> <amount> <status> [event id]');
const body = JSON.stringify({ eventId, providerReference, currency: 'GNF', amountMinor, status });
const timestamp = String(Math.floor(Date.now() / 1000));
const response = await fetch(`${process.env.APP_ORIGIN}/api/billing/callback/sandbox`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Sandbox-Timestamp': timestamp, 'X-Sandbox-Signature': signSandbox(timestamp, body) }, body });
console.log(response.status, eventId);
if (response.status !== 202) process.exitCode = 1;
