---
status: active
owner: core
last_reviewed: 2026-12-14
purpose: Compact current release checkpoint; immutable historical evidence
---

# PocketHost - /handoff 2026-12-14

FAST FLOW / MVP FIRST / 80-20 / SIMPLICITY FIRST / SUBTRACTION FIRST.

## Current authoritative checkpoint

**FR-04D RELEASE SOURCE INTEGRATION CLOSED_SCOPED / QA PASS / MAIN MERGED.** FR-04D2 prior implementation, deployment, owner setup and postactivation evidence remain accepted in their original scope. Owner subsequently reported further login-panel problems, symptoms not yet supplied. Treat them as a prioritized defect follow-up, not a new feature or whole-product PASS.

- Exact A8 LIVE: `ccdfc5deb19b83b1d68bcc5407b3f07de8c3c0e8`, branch `fr04d2-simple-setup`; clean, actual account CONFIGURED. Prior rollback object `c1ef78f395e4a482e11901dd6a7c33131d04de7f` is historical only: NEVER roll back across active account state without a newly verified compatible plan.
- Integrated main source: `4d5ed09f17b0a1b71c6d7e6bc842c1efe25cf377`; exact runtime QA `0495f673d74fcf1e784e11bfa23380e03364555f`. All LIVE auth/UI blobs retained, main installer improvements retained; disposable terminal probe uses private UNIX socket. Four merge conflicts resolved. Final change is exact formatter-only Markdown blob. No deployment: A8 remains on the accepted LIVE above.
- Private execution repo `MichalMatu/pockethost-a8-agent`, branch `agent-control`; host `pockethost-a4f991ea282c`, installation `7a6ec712-bb39-429c-a2a9-f49a8f32984e`. Task/result root `.agent/hosts/pockethost-a4f991ea282c/supervisor/7a6ec712-bb39-429c-a2a9-f49a8f32984e/`. Use exact current canonical binding; recheck intake and receipts on resume. Latest integration QA task terminal done, exit 0; no further task pending at integration closeout. No old executor/updater.

## Evidence (immutable receipts)

- [Release integration audit](https://github.com/MichalMatu/pockethost-a8-agent/commit/70b53174b01119f7c68cedb5cf31c48b1020fa1d): exact LIVE ownership and four conflicts. [QA V1](https://github.com/MichalMatu/pockethost-a8-agent/commit/835521ef3031d4c0623b0951e61d9e4961de5203): source parity, structure, boundaries PASS; format/lint failure corrected. [QA V2](https://github.com/MichalMatu/pockethost-a8-agent/commit/6769481fb93c95d8730e19640eb6122c68204b58): lint PASS; inherited Markdown formatting isolated. [Final QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/7125ae94a75ab727b6950b87edcf118aae41530a): root types, three focused backend suites, actual disposable terminal HTTP/WebSocket and source parity PASS, live unchanged. Exact formatter blob `afbacbaa6010bd1d7a88ed6c6392e849716a56dd` verified on GitHub. UX-LOCK planning passed; unrelated mapped suites intentionally deferred.

- [Functional QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/58f93dbeb7a4cd1a3c22f2254ce2551efc66785e): actual managed HTTP 4/4, UI 4/4, root types, structure, boundaries, lint, UX-LOCK 236/236 PASS; admin type and test formatting initially failed.
- [Corrected exact QA](https://github.com/MichalMatu/pockethost-a8-agent/commit/f547457b6897fe6cc9660ede17ae3a4b16eefcce): exit 0, qualified live SHA above, exact recovery-only type correction and formatting, retained functional evidence, UX-LOCK 236/236 PASS.
- [Guarded deploy](https://github.com/MichalMatu/pockethost-a8-agent/commit/4cf6a16dbe8f1884934d924851cbfaab5b5ff84e): exit 0, panel/watch/native Agent, protected services, private LAN, Node/Python and hosting policy preserved; no account creation by Agent.
- [Postactivation V1](https://github.com/MichalMatu/pockethost-a8-agent/commit/c8215ef6708c26c674232ce3c4fbf383f6853b90) and [V2](https://github.com/MichalMatu/pockethost-a8-agent/commit/f7c936fca85809348e0e2d93b1b3e0314e0bb890): diagnostic errors (marker bind assumption, JSON Accept for HTML navigation), not product failures. V2 verified direct anonymous management 401 and registration refusal.
- [Postactivation V3](https://github.com/MichalMatu/pockethost-a8-agent/commit/0c3f5c13b02dab8e543f4a4d2fd2b82927bfdda5): exit 0, configured storage, exact live SHA, panel/watch/Agent running, unique private LAN and owned health; raw browser HTTP 302 to dedicated local origin; local/LAN HTML 200, anonymous management 401, setup 409. No credentials/session/grant/account mutation.
- Prior actual isolated authenticated Static/Node/Python lifecycles, terminal UNIX socket, managed ingress cookie filtering and recovery fixture PASS; exact receipts and limits in [full immutable handoff](https://github.com/MichalMatu/PocketHost/blob/1cc106d58ef59449db7beca5cacfe351ebd30bee/docs/HANDOFF_NEXT_CHAT.md). Do not rerun them absent relevant delta.

## Remaining scope / gates

- First-run setup is direct, no Request ID, no Agent approval. Recovery remains host-authorized and generation-bound. Owner accepted trusted private LAN first-person registration and completed setup; LAN HTTP is unencrypted and same-UID code is trusted, not sandboxed. Never handle real passwords, sessions or proofs. Actual real password reset/recovery NOT_RUN; synthetic recovery PASS. Full responsive 390/768/1440 browser E2E and real authenticated hosting journey not certified. Existing three code-budget violations unchanged; no new violations. Prior admin hook lint warning tracked. No claim of whole-product security or acceptance.
- FR-01-03 and FR-04A-C/D0 CLOSED_SCOPED. FR-04D1 runtime readiness DEPLOYED_SCOPED; FR-04D hosting journey OPEN. FR-04D3 installer implementation MAIN_SOURCE_QA_PASS; **FR-04D3-PHYSICAL DEFERRED_BY_OWNER / NOT_RUN / P1 release blocker retained**. Preserve working A8; no physical reset/reinstall. FR-05 separate, not yet authorized.
- Next: prioritize reported login-panel defects once actual symptoms are supplied; group necessary fixes, preserve account state, no credentials in evidence. Continue remaining FR-04D owner journey per [runbook](FRESH_INSTALL_ACCEPTANCE.md): actual owner-hosting verification, backup/restore test data and HTTPS only with applicable disposable-target approval. Reuse accepted evidence; do not repeat historical QA. No public admin, migration, old DNS/tunnel cutover, new features, Premium or reboot. Ask only for necessary owner decisions.

## Resume

Read this file first; it supersedes stale checkpoints in historical docs. Then consult [auth contract](PANEL_AUTH_MVP.md#owner-decision-direct-first-run-setup--14-december-2026), [fresh-install runbook](FRESH_INSTALL_ACCEPTANCE.md), [AGENTS](../AGENTS.md) and [transport](LOCAL_AGENT_TERMUX.md) as needed. [Full prior handoff](https://github.com/MichalMatu/PocketHost/blob/1cc106d58ef59449db7beca5cacfe351ebd30bee/docs/HANDOFF_NEXT_CHAT.md) preserves all detailed historical evidence, release decisions and prior stages. Continue from exact source and current GitHub results, not a stale chat. Source integration is complete; no production restart performed.
