# PocketHost documentation

PocketHost v1 retains current operating instructions, development contracts, quality checks and deferred requirements. Old development history is retired; [Resume here](NEXT_STEPS.md#resume-here) records current scope and closure. The actual live source is identified in the [handoff](HANDOFF_NEXT_CHAT.md).

## Start and operate

- [Agent work modes](agents/README.md): [Dot](agents/dot.md), [Muse](agents/muse.md), [Sonnet](agents/sonnet.md). [Dot and Chat Bridge](AUTONOMOUS_WORK.md), [universal wake text](https://github.com/MichalMatu/local-agent/blob/main/docs/WAKE_PROMPT.txt), [safety](safety.md), [current plan and closure](NEXT_STEPS.md), [validation follow-ups](VALIDATION_FOLLOWUPS.md).

- [Clean installation on Termux](INSTALLATION.md), [final release acceptance](FINAL_RELEASE_ACCEPTANCE.md).
- [Fresh Install acceptance](FRESH_INSTALL_ACCEPTANCE.md) — FR-04 owner-guided physical onboarding.
- [Setup wizard](SETUP_WIZARD.md), [onboarding friction](ONBOARDING_FRICTION.md), [documentation structure plan](STRUCTURE_PLAN.md).
- [Panel login and development access](PANEL_AUTH_MVP.md), [remote panel acceptance](REMOTE_PANEL_ACCEPTANCE.md).

- [Start here](START_HERE.md), [current handoff](HANDOFF_NEXT_CHAT.md), [MVP acceptance](MVP_EXECUTION_PLAN.md), [quality gates](QUALITY_GATES.md).
- [Architecture](ARCHITECTURE.md), [code map](CODE_MAP.md), [module separation](MODULES.md).
- [A8 task flow](tooling/LOCAL_AGENT_FLOW.md), [Termux runtime](LOCAL_AGENT_TERMUX.md), [Local Agent Integration MVP](LOCAL_AGENT_INTEGRATION_MVP.md), [guarded development](DEV_ITERATION.md), [documentation rules](AGENTS.md).

## Detailed references

- [GitHub integration](GITHUB_INTEGRATION.md), [Python Hosting plan](PYTHON_HOSTING_PLAN.md).
- Historical 6 December night handoff (Git archive) (pre-v1 record retired).

- [Hosting Lifecycle & Storage Management](HOSTING_LIFECYCLE_STORAGE.md).
- [Node Hosting](NODE_HOSTING_LAN_MVP.md), [runit services](S1_RUNIT_REUSE.md), [historical MVP integration and Restic evidence](MVP_INTEGRATION_CHECKLIST.md).
- [Test Lab](TEST_LAB.md), [off-device recovery design](P1_OFF_DEVICE_RESTIC_PLAN.md), [superseded Pi tunnel proposal](CLOUDFLARE_SHARED_TUNNEL_MVP.md).
- [Navigation and screen map](NAVIGATION_MAP.md), [visual composition standard](VISUAL_COMPOSITION_STANDARD.md).
- [PR2 audit register](PRODUCT_READINESS_2_AUDIT.md).
- [Roadmap](ROADMAP.md), [UX execution plan](UX_EXECUTION_PLAN.md), [deferred feature sprints](DEFERRED_FEATURE_SPRINTS.md), [Cloudflare roadmap](CLOUDFLARE_ROADMAP.md), [upstream reuse strategy](UPSTREAM_REUSE_STRATEGY.md).

## Implemented module documents

- [`config`](modules/config.md)
- [`host`](modules/host.md)
- [`observability`](modules/observability.md)
- [`packages`](modules/packages.md)
- [`runtime`](modules/runtime.md)
- [`sites`](modules/sites.md)

Former documentation-only module scopes are recorded in [module ownership](MODULES.md).

## Historical evidence

[Retained evidence index](checkpoints/README.md) contains scoped results retained in v1. Pre-v1 public Git history was deliberately retired; private operational evidence is not published.
