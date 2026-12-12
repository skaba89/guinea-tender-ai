import { createTransport } from 'nodemailer';
import { z } from 'zod';
import { channelEnabled, type NotificationChannel } from './notification-types';

export type OutgoingMessage = { id: string; template: string; to: string; subject: string; text: string; url: string };
export type SendResult =
  | { ok: true; providerMessageId: string | null; status: number | null }
  | { ok: false; transient: boolean; errorCode: string; status: number | null; retryAfterSeconds?: number };
/** `ok` means the provider accepted the message, not that a person received it. */
export type NotificationTransport = { channel: NotificationChannel; send(message: OutgoingMessage): Promise<SendResult>; close(): void };

const TIMEOUT_MS = 20000;
const required = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
};
const loopback = (host: string) => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host);

export function smtpTransport(): NotificationTransport {
  const url = new URL(required('SMTP_URL')), from = required('NOTIFICATION_EMAIL_FROM');
  if (!['smtp:', 'smtps:'].includes(url.protocol)) throw new Error('SMTP_URL must use smtp: or smtps:');
  const mailer = createTransport({
    host: url.hostname, port: Number(url.port) || (url.protocol === 'smtps:' ? 465 : 587), secure: url.protocol === 'smtps:',
    // Credentials and personal data never travel in clear, except to a capture server on this machine.
    requireTLS: url.protocol === 'smtp:' && !loopback(url.hostname),
    auth: url.username ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) } : undefined,
    connectionTimeout: TIMEOUT_MS, greetingTimeout: TIMEOUT_MS, socketTimeout: TIMEOUT_MS, disableFileAccess: true, disableUrlAccess: true,
  });
  const domain = from.match(/@([^>\s]+)/)?.[1] ?? 'localhost';
  return {
    channel: 'email',
    async send(message) {
      try {
        // Stable Message-ID: if a crash makes us send twice, mail clients can tell it is the same message.
        const info = await mailer.sendMail({ from, to: { name: '', address: message.to }, subject: message.subject, text: message.text, messageId: `<${message.id}@${domain}>`, headers: { 'Auto-Submitted': 'auto-generated' } });
        return { ok: true, providerMessageId: info.messageId, status: null };
      } catch (error) {
        const { responseCode, code } = error as { responseCode?: number; code?: string };
        return { ok: false, transient: responseCode === undefined ? code !== 'EAUTH' && code !== 'EENVELOPE' : responseCode < 500, errorCode: `smtp_${responseCode ?? code ?? 'error'}`.toLowerCase(), status: responseCode ?? null };
      }
    },
    close: () => mailer.close(),
  };
}

const accepted = z.object({ messages: z.array(z.object({ id: z.string() })).min(1) });
const templateNames = z.record(z.string(), z.object({ name: z.string().min(1), language: z.string().min(2) }).strict());

/** Business-initiated WhatsApp messages must use a template approved by Meta: names come from the operator. */
export function whatsappTransport(): NotificationTransport {
  const base = new URL(required('WHATSAPP_API_BASE')), phoneNumberId = required('WHATSAPP_PHONE_NUMBER_ID'), token = required('WHATSAPP_ACCESS_TOKEN');
  if (base.protocol !== 'https:' && !loopback(base.hostname)) throw new Error('WHATSAPP_API_BASE must use https');
  const templates = templateNames.parse(JSON.parse(required('WHATSAPP_TEMPLATES_JSON')));
  return {
    channel: 'whatsapp',
    async send(message) {
      const template = templates[message.template];
      if (!template) return { ok: false, transient: false, errorCode: 'template_not_configured', status: null };
      let response: Response;
      try {
        response = await fetch(`${base.href.replace(/\/$/, '')}/${encodeURIComponent(phoneNumberId)}/messages`, {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messaging_product: 'whatsapp', recipient_type: 'individual', to: message.to, type: 'template',
            // Template parameters accept neither line breaks nor long texts.
            template: { name: template.name, language: { code: template.language }, components: [{ type: 'body', parameters: [{ type: 'text', text: message.subject.replace(/\s+/g, ' ').slice(0, 500) }, { type: 'text', text: message.url }] }] },
          }),
        });
      } catch { return { ok: false, transient: true, errorCode: 'whatsapp_network', status: null }; }
      const body = await response.json().catch(() => null);
      if (response.ok) {
        const parsed = accepted.safeParse(body);
        // Accepted but unreadable: sending again could deliver it twice.
        return { ok: true, providerMessageId: parsed.success ? parsed.data.messages[0].id : null, status: response.status };
      }
      const retryAfter = Number(response.headers.get('retry-after'));
      const code = Number((body as { error?: { code?: number } } | null)?.error?.code);
      return {
        ok: false, transient: response.status === 408 || response.status === 429 || response.status >= 500, status: response.status,
        errorCode: Number.isInteger(code) ? `whatsapp_${code}` : `whatsapp_http_${response.status}`,
        ...(Number.isInteger(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: Math.min(retryAfter, 86400) } : {}),
      };
    },
    close: () => undefined,
  };
}

export function enabledTransports(): NotificationTransport[] {
  return [...(channelEnabled('email') ? [smtpTransport()] : []), ...(channelEnabled('whatsapp') ? [whatsappTransport()] : [])];
}
