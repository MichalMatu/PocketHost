# Security

PocketHost is a single-owner, trusted self-hosting MVP, not an isolation boundary for untrusted tenants. Use the standard authenticated owner panel; private development mode is for an explicitly trusted private network only. Remote owner access requires separate Cloudflare Access and PocketHost authentication. Publish applications, not management, SSH, MQTT or raw Local Agent endpoints.

The Local Agent executes tasks under the Termux user, as do trusted hosted Node.js applications. Anyone authorized to write tasks to the selected private repository must be trusted with that execution authority. Use repository-scoped permissions, protect credentials and never publish tokens, private task results, databases or host-specific information.

Please report vulnerabilities privately to the repository owner via GitHub's private security reporting if enabled. Do not disclose exploitable details or credentials in public issues. See [security boundary](docs/safety.md) and [panel authentication](docs/PANEL_AUTH_MVP.md).
