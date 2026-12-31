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

### 5. Repository backups
- Owner-selected repositories are copied to the device on a schedule or
  interval configured through the AI action catalog.
- Each backup keeps a mirror of all branches and tags plus dated snapshots,
  so a force-push or deleted branch upstream does not erase the local copy.
- Retention, storage quota, read-only repository credentials, integrity
  verification and failure alerts are part of the feature, not options.
- Acceptance: a selected private repository is backed up on schedule,
  verified, and restored into a clean checkout on the device.
- Candidate to evaluate: a local Git forge module based on Forgejo in
  Termux, managed as a separate service with its own data, backup and
  licence boundary. Check whether it earns its place beside plain mirror
  and snapshot backups before committing to it.

### 6. Email notifications for projects
- Projects need outbound email out of the box: a shop or service hosted on
  PocketHost must notify the owner about new requests without each project
  carrying its own SMTP configuration.
- One shared SMTP service in PocketHost, configured once by the owner
  through the AI action catalog. Credentials live in PocketHost secret
  storage, never in project files or repositories.
- Projects send through a local PocketHost API with per-project limits, a
  durable queue with retry, and delivery status the owner and the AI can
  inspect. A project never sees the SMTP password.
- First use case: notification about a new customer request from a hosted
  shop, with a link to the admin view.
- Acceptance: a hosted project sends a notification email through the
  PocketHost API, delivery is verified, and no credential appears in the
  project source, logs or repository.

### 7. One-click deploy from a GitHub repository
- Gap found 2026-12-31 with the 3DCena calculator: today the owner would
  have to build the project on a computer and upload the output folder by
  hand. That is a product gap. The target flow is: point at a GitHub
  repository, press play, everything configures itself, open the working
  page.
- PocketHost detects the project type and framework from the repository:
  static HTML, Vite/React and similar frontend builds, Node, Python and
  Go services. Detection reads the usual manifests and lockfiles and shows
  the owner what it found before anything runs.
- From the detection PocketHost derives and performs the whole pipeline:
  dependency installation, build command, output directory, start
  command, assigned port, HTTP readiness check and publication on a
  subdomain. No manual build on another machine, no manual upload of
  build output.
- The same pipeline is available to an AI in chat through the action
  catalog (section 2): import repository, plan, stage, start, publish
  with approval, diagnose. Panel and chat are two front ends to one
  deploy engine, never two implementations.
- Failures are reported in plain language: which stage failed, the
  relevant log lines, and the next action for the owner. A failed build
  or start never replaces the currently working release; rollback to the
  previous release is one action in the panel and in the action catalog.
- Resource limits apply to installs and builds on the device, and a
  build that exceeds them fails cleanly with a readable reason instead of
  destabilising other projects.
- Acceptance: the 3DCena repository selected in the panel ends as a
  working page on a subdomain, with no manual build on a computer and no
  manual upload of the dist folder.

### 8. Static import file naming UX
- Gap found 2026-12-31 importing print-quote: the panel rejected the
  single file `print-quote-index.html` with "Folder needs a nonempty
  index.html at the root or inside one top-level folder", although the
  folder was not empty. The only problem was the file name, and the
  message did not say so.
- Import accepts a single HTML file under any name and renames it to
  `index.html` itself. The owner never renames files on a computer to
  satisfy the panel.
- If a name really cannot be accepted, the error says plainly which
  file was selected and that the required name is exactly `index.html`,
  and offers a rename button in the panel that fixes it in one click.
  Error messages name the actual cause, never a misleading one such as
  an empty folder when files were selected.
- Acceptance: the owner uploads `print-quote-index.html` and the import
  succeeds with no manual rename, or the panel shows the exact reason
  and fixes it with one click in the panel.

- Gap found 2026-12-31 importing a folder from a Mac: the panel
  rejected the import because the folder contained hidden system files
  such as `.DS_Store` and told the owner to remove them by hand.
  Import ignores known operating-system metadata files itself, including
  `.DS_Store`, `Thumbs.db` and `desktop.ini`, tells the owner which
  files it skipped, and imports everything else. The owner never cleans
  system files out of a folder to satisfy the panel.
- Acceptance: a folder containing `index.html` and `.DS_Store` imports
  successfully with no manual cleanup, and the panel reports that
  `.DS_Store` was skipped.

- Gap found 2026-12-31 importing print-quote, a one-file page of about
  46 KB: the panel offers no way to add a single file, import requires a
  folder, and pasting code is capped at about 32 KB, so the page passes
  neither simple path. The owner called this an ordeal instead of plug
  and play.
- Import accepts a single HTML file under any name, with a size limit at
  least as large as the static per-file upload limit. No folder is
  required for a one-file site.
- Pasting code accepts at least the same size as file upload, at least
  2 MiB, with no 32 KB cap. If any limit remains, the panel states it
  before pasting and shows the current size against it.
- One flow covers the whole job: choose the file or paste the code, name
  the site and subdomain, publish. No folder preparation, no renaming
  and no cleaning system files such as `.DS_Store` on a computer.
- Acceptance: the 46 KB print-quote `index.html` is added by one file
  selection or by pasting, and published under a subdomain, with no
  computer steps beyond choosing the file.

### 9. Packaging: one APK on a Termux fork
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
