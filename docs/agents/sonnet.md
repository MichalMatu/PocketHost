---
status: active
owner: core
last_reviewed: 2026-12-25
purpose: Sonnet independent audit mode
---

# Sonnet mode

Independent audit and cross-check. Read-only by default: pinned snapshot,
evidence per finding, severity, exact files and lines. Compare against the
same finding list other auditors used; do not modify code, documentation or
another agent queue unless the owner explicitly assigns a fix scope.
