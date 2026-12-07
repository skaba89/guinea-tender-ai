# REC HTTP admission probe
Run bun scripts/probe-rec-http.ts http://127.0.0.1:3302 against an initialized isolated REC instance. Tests health, readiness and anonymous access rejection on three company APIs. No external URL, no credentials, no writes. This is a limited smoke probe, not full E2E or production admission. Automated test uses injected responses; live REC execution remains required.
