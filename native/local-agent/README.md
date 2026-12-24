# Bundled Local Agent

Source: [upstream v4.20.16](https://github.com/MichalMatu/local-agent-public/tree/5575f66ecf001450b099a0b5df0577a8a0e55169), Apache-2.0; see LICENSE.

The Termux package and exact Linux dependency list in upstream package.py are vendored here. The imported runtime is preserved except for the narrow PocketHost integration adaptations described below. Packaging and test fixture paths are adapted to this module layout. No private task history, credentials, deployment-specific updater or installed state is included. This module is not a standalone installer. Use PocketHost's standard installation/configuration flow.

The owner-selected retention refinement also vendors upstream `platforms/linux/core/linux_agent/host_git_retention.py` (blob `4e0cb3a991770766c75692ad1c453cccd4af4a70`) and its real-Git test (blob `5cc9b71bab493f955f80e7d7e04c03136d2fc32b`). Remote retirement supports the explicit quiesced CLI and an opted-in idle hook for new PocketHost installations, one bounded batch of ten under the existing daemon lock. No second scheduler. A compact v2 completion remains at the result path to prevent replay; original payloads remain in Git commit history.

PocketHost-specific transport adaptation: `linux_agent/git_credentials.py` supplies the selected repository's HTTPS token only to Git subprocesses from private local state. Existing SSH/local transport configuration keeps its original path. No token is placed in task payloads, global environment or Git URLs.
