# Documentation agent rules

## Scope

Keep one current instruction per topic. Only `NEXT_STEPS.md#resume-here` orders work; handoff holds verified facts; follow-ups holds blockers/frozen backlog. Compress historical evidence to immutable Git links while retaining meaningful existing anchors. Git `d801da7` contains pre-slimming docs.

## Forbidden

No chronology, transcripts, copied test logs, secret/host IDs, duplicated plans or stale SHA claimed current.

## Gate

Preserve headings, frontmatter and relative links. Follow root code → deploy → verify for product changes. Docs-only: commit to Git without automatic Markdown checks, build or restart. For routine non-destructive QA, the standing owner consent in root AGENTS.md applies; on A8 always pin exact SHA and scope. Docs-only edits need no tests or restart.
