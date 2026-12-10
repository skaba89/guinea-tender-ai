# Commercial acceptance — Tender360 Africa

Default: NO-GO until reviewed evidence exists for the exact release commit. Green CI alone is not commercial acceptance.

| Domain | Required evidence |
|---|---|
| G100 | Authorized live publisher collection, provenance, deduplication, failed source handling |
| G101 | Real model invocation with approved references, missing evidence and fabricated citation rejection |
| G102 | Tenant-scoped encrypted storage, retrieval, expiry, negative authorization |
| G103 | Authenticated dossier workflow, open PDF/DOCX/XLSX/ZIP and verify manifest |
| G104 | Multi-line financial reconciliation, configured taxes, rounding and no external cost disclosure |
| G105 | Multi-user approval and authorization, audit and concurrent edits |
| G106 | Email and WhatsApp sandbox, retry and deduplication |
| G107 | Browser network interruption, reconnect, conflicting revision, no tenant data leakage |
| G108 | Payment sandbox, authenticated callbacks, duplicate events and quota reconciliation |
| G109 | Browser E2E, load test, REC HTTP checks, restore drill and security review |

For each evidence record retain release SHA, environment, commands, actual results, artifact location, timestamp, reviewer and limitations. Redact secrets and personal data. Fixtures never substitute for live publisher or provider proof.

Suggested initial load acceptance targets (not measured): 50 concurrent users, p95 read latency under 2 seconds, error rate below 1%; validate workload and targets with owner. Measure document generation separately. Restore objectives must be agreed before qualification.

No automatic production activation. Human owner approval after integration CI and review of evidence is required.
