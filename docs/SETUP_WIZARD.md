---
status: active
owner: product
last_reviewed: 2026-12-25
purpose: Setup wizard from owner account to Local Agent control
---

# Setup wizard — owner account to Local Agent control

Owner direction, 25 December 2026: after the clean S22+ run, polish the path
from installation to Local Agent control so a non-technical owner, guided by an
AI chat, can complete it. The highest friction is before agent control; after
it, the AI operates the device directly. Evidence and friction list:
[ONBOARDING_FRICTION.md](ONBOARDING_FRICTION.md).

## Fit with existing plans

- Roadmap P1 "One reliable first-run journey": fresh install, owner login,
  Local Agent pairing, one real task. The wizard is the panel half of P1.
- FR-04 fresh install journey: the S22+ clean run supplies the physical
  evidence FR-04D3 lacked; the wizard closes the first-run UX gap.
- NEXT_STEPS owner cutline: no autonomous product work; this wizard is new
  explicit owner direction and is recorded there.
- Existing GitHub and Local Agent pages stay for advanced use. The wizard is a
  guided steps inside the existing GitHub and Local Agent pages; no separate
  Setup screen, no duplicated panels, no second account system.

## Design rules

1. State comes from real checks, never declarations: GitHub connected or not,
   private repository present or not, agent configured and running or not.
   The wizard can be opened at any time and shows the truth.
2. One step per screen, one primary action, numbered steps.
3. Exit and return at any time; guidance never blocks the panel and has no
   separate menu entry. Steps live where the action happens: GitHub page
   steps 1-3, Local Agent page steps 4-5.
4. The AI chat guides outside the panel; the wizard guides inside it. Each
   step states exactly what to click and what success looks like.

## Steps

1. Create the private transport repository. Link to GitHub with the name and
   private visibility prefilled; empty repository, no README or .gitignore.
   Manual creation stays: the GitHub integration cannot create repositories.
2. Create the token. Exposed "Create token on GitHub" action with exact
   settings: only the agent repository, Contents Read and write, Metadata
   Read-only. One token covers panel connection and agent write.
3. Paste the token; Connect and Test connection as one action.
4. Choose the repository (preselected when only one private repository
   matches) and Save & Start. The optional separate write-token field is
   hidden behind an advanced option when the connected credential already
   has write access.
5. Copy the AI pairing instructions and verify one real task result. The
   wizard shows the agent running with host and installation identity.

## Outside the wizard

Termux from F-Droid, unrestricted battery and the one-command installer stay
before the panel. `termux-wake-lock` in the install command also switched the
Android battery setting to unrestricted on the S22+ run. The AI chat gives the
single copy-paste command; the installer retries transient failures, resumes
after the Debian rootfs step and prints both panel addresses, local
`127.0.0.1:8787` and LAN gateway port `18878` with owner login required.

## Acceptance

- Clean device: install one command, create owner account, wizard steps 1-5,
  first remote task done, without the owner guessing any setting.
- Reopening Setup after completion shows verified status from real checks.
- Existing GitHub and Local Agent pages unchanged in behavior.
- Mapped UI tests for each step state; no regression in pairing flow.

## Closeup 2026-12-25

Implemented without a duplicate Setup page: guided steps on the GitHub page,
exposed token creation, pairing prompt description and improved prompt text on
the Local Agent page. Clean-device evidence: one-command install PASS, owner
account, LAN login, private transport repository, token, Save & Start, first
remote task done. Remaining: UX-LOCK full verification on full history,
documentation group migration, installer partial-clone cleanup.
