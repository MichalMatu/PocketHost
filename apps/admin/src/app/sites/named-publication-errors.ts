/** Only known Named publication rejection codes become user-visible messages. */
const messages: Record<string, string> = {
  "named-publication-conflict": "This address or application already has a publication. Choose an unused subdomain.",
  "cloudflare-hostname-conflict": "This hostname is already in use. Choose another subdomain.",
  "cloudflare-permission-denied": "Cloudflare denied access. Check Tunnel and DNS Edit permissions.",
  "active-quick-publication": "Unpublish this application's temporary HTTPS address first.",
  "named-application-unavailable": "The application is not ready. Check its local HTTP status.",
  "named-publication-reconciliation-required": "Publication needs reconciliation. Refresh to check the current state.",
}

export class NamedPublicationRefusal extends Error {
  readonly code: string
  constructor(code: string) {
    super(Object.hasOwn(messages, code) ? messages[code] : "Publication state unavailable. Refresh before another action.")
    this.code = code
  }
  get isConflict() {
    return this.code === "named-publication-conflict" || this.code === "cloudflare-hostname-conflict"
  }
}

export async function namedPublicationRefusal(response: Response): Promise<NamedPublicationRefusal> {
  const value: unknown = await response.json().catch(() => null)
  const code = value && typeof value === "object" && "error" in value && typeof value.error === "string" &&
    Object.hasOwn(messages, value.error) ? value.error : "unconfirmed"
  return new NamedPublicationRefusal(code)
}
