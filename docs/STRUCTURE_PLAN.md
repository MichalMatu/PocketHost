---
status: active
owner: core
last_reviewed: 2026-12-25
purpose: Documentation structure cleanup without breaking links or gates
---

# Documentation structure plan

Golden standard: every document has one home, one purpose and one index entry;
current instructions are separated from historical evidence; quality gates
prove it on every change.

## Current state

Code separation is clean and gate-enforced: `apps/admin/`, `src/shared/`,
`src/modules/`, `native/`, `ops/termux/`, `scripts/quality/`, `tests/`.
Documentation is flat: 38 files in `docs/` plus `agents/`, `modules/`,
`tooling/`, `checkpoints/`. Plans, acceptance records, audits and operating
instructions sit side by side.

## Quality control

Existing gate: `scripts/quality/check-docs.mjs`. It enforces the docs index,
frontmatter, context budgets for hot-path files and link integrity. Run it
before and after every documentation change; a red gate blocks the commit.
New documents must be added to [README.md](README.md) in the same commit.

## Target structure

- `docs/product/` — roadmap, installation, setup wizard, onboarding.
- `docs/operations/` — next steps, handoff, safety, deployment, quality gates.
- `docs/agents/` — per-agent work modes. Done.
- `docs/modules/` — module ownership. Done.
- `docs/history/` — acceptance records, audits, checkpoints, closed plans.
- `docs/` root keeps only `START_HERE.md`, `README.md` index and this plan
  until migration completes.

## Migration rules

1. Move one group at a time; update every inbound link in the same commit.
2. Run `check-docs.mjs` and structure/boundary gates after each group.
3. Never move a file another agent queue references without reconciling first.
4. Historical anchors cited by receipts keep a redirect stub or stay put.
5. No content edits during moves; structure only, so diffs stay reviewable.
