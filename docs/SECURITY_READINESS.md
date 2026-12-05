# Security readiness — P0

Baseline f0f50ff; status: NO-GO for public production.

## Tracked sensitive artifacts
The public repository contains `.env` and `db/custom.db`. Their contents were not inspected. Treat possible credentials as exposed until reviewed by an authorized maintainer. Inventory configuration locally without printing values, rotate/revoke exposed credentials at their providers, examine database contents for personal or customer information, preserve an encrypted authorized backup, remove these artifacts from tracking and review historical exposure. History rewriting requires separate approval and coordination; removal from HEAD alone does not erase historical exposure.

## Release blockers
- Require authenticated sessions and server-side authorization for every nonpublic API, including analysis and mutations.
- Introduce tenant isolation, ownership checks and cross-tenant negative tests.
- Keep destructive seed operations off public deployments; migrate to an isolated CLI and add regression tests.
- Separate demo and real opportunities; no fictitious tenders in production.
- Add rate limits, input limits, secure logging and provider usage quotas.
- Treat documents as untrusted data; validate extracted claims and require human approval before submission.
- Verify dependency scanning, CI, backup and isolated restore before release.

## Acceptance evidence
Record commit SHA, redacted scanner results, credential rotation confirmation, negative authorization tests, tenant isolation tests, and restore drill. Never paste secrets into tickets or logs. No production authorization until all P0 controls pass.
