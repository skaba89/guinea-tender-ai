# P08 notification providers

Email and WhatsApp providers are not contracted in this environment. No customer message is sent, and no sandbox relay is contacted.

Compatible options that are not integrated:

- SMTP sandbox. No host, port, credentials, or relay is configured, and none is called.
- WhatsApp Cloud API sandbox. No Meta app, token, phone number id, or Graph API call is configured.

`POST /api/notifications/outbox` stores consent-checked intents under the absolute directory `NOTIFICATION_OUTBOX_ROOT` (files mode 0600). The same company, channel, template, and dedupe key keep a single pending row. A recipient opted out of a channel is refused. Dispatch records a local attempt and sets `sandbox_recorded`. That status is a file write, not a send. It never means `delivered_to_provider`. `deliveryAuthorized` from `assessNotificationRetry` stays false. Tests may inject a transient failure; the same policy decides the delay. When it refuses another retry, the row becomes `failed_permanent`.

Destinations are not stored in full. The file keeps a SHA-256 digest plus a last-4 hint, or only a destination id. Audit entries keep an id, a timestamp, a status, and an attempt count.

If `NOTIFICATION_OUTBOX_ROOT` is unset or not absolute, the route returns 503 before it reads a session. The route requires `APP_ORIGIN`, refuses a `Sec-Fetch-Site` value other than `same-origin` or `none`, and authorizes the company with `bid:write` because no notification permission exists.
