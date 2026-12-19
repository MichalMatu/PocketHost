---
status: active
owner: core
last_reviewed: 2026-12-19
purpose: Existing private-LAN GitHub account and pinned project onboarding
---

# GitHub integration — private LAN

Settings → Platform → Git / GitHub is the canonical account and repository
workspace. Local panel checkout observations remain independent of remote access.
The connection accepts a GitHub fine-grained personal access token restricted
to the owner's selected repositories, with Contents read-only and Metadata
read-only. Connect verifies the account and accessible repository list before
saving the token in the existing app-private settings directory. The credential
is not added to Git, the shell credential store or a hosted application.
Disconnect removes the local configuration, not the remote GitHub token.

Page refresh reads local configuration only. Test connection reads the remote
account and repository list. Select a repository and branch to inspect directories
at the exact commit returned by GitHub; project markers are filenames, not
executed code. No repository write, clone, deployment, package installation,
webhook or background polling is performed by account management.

Add project → Import from GitHub uses the connected account for public/private
repository, branch and directory selection and pinned manifest analysis.
Compatible Node marker analysis permits Continue to application setup;
unsupported types or missing npm lock/entrypoint are reported explicitly.
Creating the private application and loading the selected GitHub source are
separate owner actions. The source preview checks the exact repository, commit
and directory, returns bounded allowlisted source into the existing draft editor,
and uses the host-owned credential only for GitHub REST reads. Source staging,
dependency preparation/build and execution remain explicit separate operations.
Existing public root import remains available. Node ZIP/folder draft imports use
the same existing source validation; ZIP supports classic STORE and DEFLATE
with a 2 MiB archive limit and native browser decompression. No implicit
dependency conversion, package installation or deployment.

Dependencies & build supports editing direct draft requirements and explicitly
resolving a compatible npm lock without installing packages. The owner still
stages the reviewed source and separately approves preparation and execution.
An explicit pinned GitHub draft can be loaded if only an npm lock is missing;
existing alternative locks and non-npm manifests are not silently converted.

G5 real A8 API qualification passed with a separate pinned private BizPage
profile: draft preview, npm lock resolution, staging, dependency installation,
private data provisioning, local activation, functional synthetic record and
hash-preserving restart. The canonical pnpm project was not changed. This is
not a real browser click-through, visual acceptance or general pnpm support.
See [Acceptance record](https://github.com/MichalMatu/PocketHost/blob/0838c2f725de80eccab48d273be6517fd4aa150b/docs/HANDOFF_NEXT_CHAT.md#github-and-application-onboarding--g1g2-closeout)
for scoped qualification and G5 acceptance boundaries.

This uses the existing owner-approved trusted private LAN panel, not a public
admin endpoint or new authentication layer. The account and token are configured
by the owner. Never send the token through ChatGPT, Git tasks or repository files.
