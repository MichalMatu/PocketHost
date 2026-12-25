---
status: active
owner: product
last_reviewed: 2026-12-25
purpose: Onboarding friction list from the first clean-device run to Local Agent control
---

# Onboarding friction — install to Local Agent control

Goal: a non-technical owner, guided by an AI chat, reaches Local Agent control
with minimum friction. Everything before agent control is the highest-friction
part; after it, the AI can operate the device directly.

Evidence: clean Samsung S22+ run, 2026-12-25. One-command install PASS
uninterrupted, owner account created, LAN panel login from a laptop, private
transport repository created, GitHub token connected, Local Agent Save & Start,
first remote task done in 0.355 s.

## Friction found, in order

1. Termux must come from F-Droid; the Play Store build is too old. The
   installer must say this before the user installs the wrong build.
2. Battery optimization must be set to unrestricted or Android kills Termux.
3. The install command is long because fresh Termux has no curl/openssl/libc++.
   Keep it one copy-paste line with wake-lock; the script retries transient
   package, clone and npm failures and resumes after the Debian rootfs step.
4. Installer output must show both panel addresses: local
   `http://127.0.0.1:8787/` and LAN `http://<device-ip>:18878/`. The LAN
   gateway port differs from the local panel port; docs previously implied LAN
   was off by default, while it is on with owner login required.
5. Creating the private transport repository is manual; the GitHub integration
   cannot create repositories (403). The panel link should prefill the name
   and private visibility.
6. "Create token" was a small link inside fine print. It is a required step
   and must be exposed as Step 1 with exact settings: only the agent
   repository, Contents Read and write, Metadata Read-only.
7. The GitHub page text says Contents Read-only, but the agent needs write.
   One token with write on the agent repository covers both; the separate
   optional write-token field on the Local Agent page looks required and
   confuses. Hide it behind an advanced option or label it clearly optional
   when the connected credential already has write access.
8. Local Agent setup page layout: number the steps, preselect the only
   private repository, make the next action obvious.

## Done already

- One-command installer with retries, resume and both panel links.
- LAN link uses gateway port 18878; docs state owner login required in LAN.
- Create-token links exposed as explicit steps; guided steps on GitHub page; pairing prompt described and improved. No duplicate Setup page or menu entry.

## Next

- Prefilled create-repository link and numbered setup steps in the panel.
- Token instructions inline with exact permission settings.
- Re-run the clean-device flow with a non-technical script: AI gives one step,
  owner does it in the panel, returns with a screenshot when unsure.
