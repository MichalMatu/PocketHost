# PocketHost

**Turn your Android phone into a self-hosted web server, managed from a browser or assisted by AI from a chat.**

PocketHost runs on [Termux for Android](https://github.com/termux/termux-app). Give an unused phone a second life as a personal home server: host websites and applications, manage files and services, and publish selected applications over HTTPS without exposing your management interface.

[Get PocketHost v1.0.0](https://github.com/MichalMatu/PocketHost/releases/tag/v1.0.0) · [Installation](docs/INSTALLATION.md) · [Documentation](docs/README.md) · [Roadmap](docs/ROADMAP.md)

## Why PocketHost?

- **Android as a server:** use hardware you already own, with a web dashboard that works on the phone and on other devices on your private network.
- **Host real applications:** Static HTML/CSS/JS sites, trusted Node.js applications and Python applications; import supported GitHub repositories, folders or ZIP archives.
- **AI-assisted administration:** the bundled Local Agent lets an authorized AI chat inspect the server, execute approved tasks, configure services and report verified results, using the existing GitHub-based task transport.
- **Publish selectively:** connect owned domains via Cloudflare Tunnel for public HTTPS application access; keep administrator access protected.
- **Manage one host:** inspect resources, packages, files, service health, logs, releases, rollback and supported backups from one panel.

No root access or dedicated desktop server is required for the standard Termux setup.

## Manage your phone from a chat

PocketHost ships with a bundled [Local Agent](native/local-agent/README.md). It is prepared by the standard installer but stays disabled until you configure and start it. The agent runs independently of the panel and uses a private GitHub repository as its task and result channel.

```text
Authorized AI chat
        |
        | private GitHub task / verified result
        v
Local Agent on Android (Termux)
        |
        v
PocketHost + owned Static / Node.js / Python applications
```

1. Install PocketHost and open its local dashboard.
2. Connect your GitHub account and select an existing **private** repository in the Local Agent configuration.
3. Save and start the agent, copy its pairing instructions into your AI chat, and verify a harmless test task and result.
4. Ask the chat to inspect or configure your server within the permissions you grant. Keep sensitive changes and destructive operations under explicit owner control.

For example, after pairing you can ask:

- "Check the free storage and running services. Explain what needs attention."
- "Review this GitHub project and prepare it for hosting on my phone."
- "Check why my application did not start. Do not modify production data."
- "Prepare a publishing plan for an unused subdomain; ask before changing DNS."

The task execution and receipt mechanism has been verified on the Galaxy A8. Fully automated natural-language onboarding, a comprehensive catalog of structured AI actions, and clean-device acceptance remain development goals, not claims that every chat/provider supports them today.

**Security:** only grant private task-repository write access to trusted operators. Authorized writers can execute commands as the Termux user; this is not a sandbox or multi-tenant control plane. Never put tokens, passwords or private task results in the public project repository. Read [the Local Agent integration guide](docs/LOCAL_AGENT_INTEGRATION_MVP.md).

## Quick start

Use a **fresh official Termux installation**. Android background restrictions can stop processes; first prepare the phone using the [Android background hosting guide](docs/INSTALLATION.md#prepare-android-for-reliable-background-hosting).

On the phone, install the standard PocketHost profile:

```sh
termux-wake-lock; apt-get -o APT::Update::Error-Mode=any update && apt-get --no-remove -y -o Dpkg::Options::=--force-confnew install curl openssl libc++ && curl --version >/dev/null && bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/MichalMatu/PocketHost/main/install.sh | sh'
```

Open `http://127.0.0.1:8787/` in the Android browser. Enable private LAN access in Settings if you want to use another device. Optional services and publishing are explicitly configured; the installer does not expose your dashboard to the Internet.

This is a **fresh-install command, not an updater**. The installer refuses an existing PocketHost setup. The current standard installer has incremental A8 qualification, but a full fresh-device run remains deferred. For requirements, known package and Android constraints, a release-pinned installation and troubleshooting, see the [installation guide](docs/INSTALLATION.md).

## Features at a glance

| Capability | What it provides |
| --- | --- |
| Host dashboard | Resource information, health checks, Termux packages, file manager, SSH and terminal |
| Static hosting | HTML, ZIP/folder intake, releases, update and rollback |
| Node.js hosting | Reviewed source, dependencies, guarded deploy, readiness, logs, rollback |
| Python hosting | Reviewed dependencies, Debian ARM64 runtime, owned persistent data and guarded lifecycle |
| Application publishing | Local HTTP and opted-in owned Cloudflare Quick/Named HTTPS routes |
| Local Agent | Private task transport, actual execution state, pause/control, diagnostics and results |
| Backup and recovery | Scoped encrypted local Restic snapshots, isolated staging restore and release rollback |

## Tested in real use

The v1 application baseline runs on a Samsung Galaxy A8 (Android 9/Termux). Two real services, including a Python photo/map application with several gigabytes of media, were migrated and verified on that same phone, with public HTTPS and protected admin access. See [verified evidence and limits](docs/HANDOFF_NEXT_CHAT.md).

PocketHost is an owner-operated MVP, not a public multi-tenant service. The standard owner panel requires PocketHost authentication; remote panel access is separate from application publishing and protected by Cloudflare Access plus PocketHost login. Trusted hosted Node code shares the Termux UID. A full clean installation, actual Android reboot recovery, off-device disaster recovery and isolation of untrusted workloads are not yet certified.

## Learn more

- [Installation and Android settings](docs/INSTALLATION.md)
- [Local Agent: integration and pairing](docs/LOCAL_AGENT_INTEGRATION_MVP.md)
- [Architecture and code map](docs/ARCHITECTURE.md)
- [Security](SECURITY.md) and [contributing](CONTRIBUTING.md)
- [Development roadmap and priorities](docs/ROADMAP.md)

## License

PocketHost's own code is licensed under [Apache License 2.0](LICENSE). The bundled Local Agent retains its [Apache-2.0 license](native/local-agent/LICENSE); the imported frontend retains its [MIT license and copyright notice](apps/admin/LICENSE.upstream.md). Other third-party dependencies and materials retain their own applicable terms.
