# Bundled Local Agent

Source: https://github.com/MichalMatu/local-agent-public/tree/5575f66ecf001450b099a0b5df0577a8a0e55169 (v4.20.16), Apache-2.0; see LICENSE.

The Termux package and exact Linux dependency list in upstream package.py are vendored here. Runtime Python files are copied unchanged. Packaging and test fixture paths are adapted to this module layout. No private task history, credentials, deployment-specific updater or installed state is included. This module is not a standalone installer. Use PocketHost's standard installation/configuration flow.
