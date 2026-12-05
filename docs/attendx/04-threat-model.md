# AttendX AI — Phase 0: Security Threat Model & Privacy Checklist

## Assets & trust boundaries
1. **Biometric templates (128-d embeddings)** — highest sensitivity. Server-side only, never returned by any API; deleted on cascade/revocation.
2. **Credentials** — bcrypt hashes (cost ≥10), JWT secret (env-only), camera RTSP credentials (encrypted at rest, scrubbed from every response, never sent to browser).
3. **Attendance integrity** — financial-grade audit trail; corrections require reason + actor; disputes state-machine.
4. **Tenant data** — full isolation via institutionId scoping on every query.

## Threats → mitigations (STRIDE summary)

| Threat | Vector | Mitigation |
| --- | --- | --- |
| Spoofing | Photo replay at camera | Liveness motion heuristic (documented limits) + temporal evidence; never presented as guaranteed anti-spoofing |
| Spoofing | Token theft | httpOnly SameSite JWT, 12h expiry, per-request user re-validation, revocation on deactivation |
| Tampering | Attendance edits without trail | Corrections only via service layer; reason mandatory; AuditLog(prev→new) immutable |
| Tampering | IDOR across tenants/students | UUID cuid ids + ownership/tenant checks on every route + role gates |
| Repudiation | "I didn't change that" | Audit entries with actor, role, IP, timestamp, model/policy version |
| Info disclosure | Embeddings/snapshots leaking | Never serialized in responses; snapshots stripped from lists; payload caps; generic error envelopes |
| Info disclosure | Camera credentials | Stored server-side (encrypted), scrubbed in serializers; frontend only gets id/name/status |
| DoS | Login/recognition brute force | In-memory rate limits (login 10/min/IP; recognition 240/min/IP); payload caps |
| Elevation | Role confusion across portals | Portal↔role matrix enforced at login AND per-route guards |
| SQLi / injection | Any input | Prisma parameterization + Zod validation on every boundary; **LLM never executes SQL** — tool-calling over fixed analytics functions only |
| Misconfig | Secrets in repo | .env gitignored; .env.example documents; no secrets in code/logs |

## Privacy obligations (DPDP-aligned)
- **Consent**: biometric enrollment requires recorded consent (granted date, model version); revocation deletes templates immediately and is audited.
- **Non-biometric alternative**: manual attendance always available; students may be EXEMPT.
- **Data minimization**: no raw video/images stored by default; optional 96px thumbnails only.
- **Transparency**: privacy notices on enrollment UI + student portal "How my attendance works" page.
- **Retention**: snapshot retention setting; purge job; audit of deletions.
- **Human in the loop**: review queue + disputes; no automated punitive decisions.
- **Deployment gate**: real-world rollout requires institutional approval + legal/privacy review (documented in deployment guide).

## Secure defaults checklist (enforced per phase)
- [x] bcrypt + JWT httpOnly cookie · rate limits · Zod everywhere
- [ ] P2: per-portal role matrix + tenant guard middleware
- [ ] P5: RTSP credential encryption at rest + health events
- [ ] P8: WebSocket auth (token handshake) + room authorization
- [ ] P10: assistant tool allow-list + RAG permission filtering + citation enforcement
- [ ] P11: structured logging (no PII/biometrics), security test pass, dependency audit
