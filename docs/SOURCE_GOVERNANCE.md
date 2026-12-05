# Source onboarding and evidence contract
Initial candidates: Guinea public procurement portals, African Development Bank, World Bank, UNGM. Candidate status is not a claim of working integration.
For every source record owner, verified canonical URL, permitted access mechanism, terms, language, country, rate limit, last successful retrieval and error state. Prefer documented API or authorized feeds. No bypass of access restrictions.
Normalize issuer, external reference, lot, original URL, publication/deadline with timezone, currency and amount when known, fetched timestamp, document hash and version. Keep source provenance, amendments and cancellations. Unknown fields remain unknown. Distinguish real and synthetic records. Do not infer publication dates from retrieval time.
Use idempotent upsert per source and reference; cross-source candidate deduplication requires provenance preservation and review of ambiguous matches. Retry boundedly; enforce safe outbound destination validation and document size limits.
Acceptance: verified source permission, recorded sample fixtures, replay without duplicate rows, amendment tracking, failure alerts and no fictional records in production.
