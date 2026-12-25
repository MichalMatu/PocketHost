---
status: active
owner: core
last_reviewed: 2026-12-25
purpose: Commercial product plan, decoupled dependencies, AI-chat configured hosting
---

# PocketHost — Product Plan

Vision: one application on an Android phone. The owner talks to an AI in chat;
the AI configures the device, deploys websites and services, and verifies the
result. No shell for the AI, no pilot device names, no hardcoded domains.

## Order of work

Dependencies first. Packaging last: a fork wraps a working product, it does
not repair one.

### 1. Security boundary
- K1: no unauthenticated API in the unconfigured state.
- K2: owner login required on LAN, off only locally on the device. Decided.
- W1: no unauthenticated companion shell channel.
- Acceptance: fresh install exposes no management surface without owner login.

### 2. AI action catalog
- One contract: status, plan, configure, import, stage, start, stop,
  diagnose, publish with approval.
- Read-only first. Sensitive effects need explicit approval, exact target and
  scope, preflight, idempotency, durable result, no uncertain replay,
  independent verification.
- Acceptance: an AI in chat deploys a small site end to end through actions
  only, with a verifiable result.

### 3. Per-device configuration
- Remote panel address, tunnel, Access application and device name come from
  device configuration, never from source constants.
- Each device gets its own address, tunnel and Access policy.
- Acceptance: two devices, two panels, two addresses, no code change.

### 4. Updates and recovery
- Separate update channels for the application and PocketHost, with rollback.
- Configuration backup before update, restore after failure.
- Survive phone restart: services return without owner intervention.
- Acceptance: update and rollback verified on a disposable device.

### 5. Packaging: one APK on a Termux fork
- Minimal fork: branding, PocketHost preinstalled, start configuration.
  Zero changes to the Termux engine; rebase on upstream is the maintenance
  model.
- Companion functions move into the fork: boot, battery, notifications, USB.
  No separate companion application, no external shell channel.
- Licence boundary: the fork stays open under GPLv3, PocketHost is a separate
  layer with its own licence, communicating through local APIs and files.
- Acceptance: install one APK, open it, create the owner account, pair the AI,
  deploy a site. No terminal, no manual steps.

## Rules
- Product language only: functions and acceptance criteria, no device names,
  domains or dates in execution documents.
- One writer at a time across agent modes.
- Every stage ends with device evidence, not declarations.
