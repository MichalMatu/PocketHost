# Contributing to PocketHost

Start with [the README](README.md), [roadmap](docs/ROADMAP.md) and [architecture](docs/ARCHITECTURE.md). Open an issue describing the actual user problem, device/Android/Termux environment, expected behavior and safe reproduction. Do not include credentials, private task receipts or personal data.

Prefer a small coherent change that reuses the existing panel, host and Local Agent contracts. Follow [AGENTS.md](AGENTS.md): keep the accepted UX-LOCK, use focused tests for changed behavior, and report exact-source evidence. Never test on a production host or restart protected services without authorization.

The v1 public baseline is intentionally clean. Source and documentation changes do not imply deployment. See [security](SECURITY.md) and [license](LICENSE).
