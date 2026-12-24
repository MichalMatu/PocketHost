import { PanelLocalOnlyOperation, type PanelOwnerHandler } from "../../../src/modules/host/panel-owner-mount.ts"
import { hasRemotePanelOwnerSession } from "../../../src/modules/host/panel-auth-http.ts"
import { restoreNamedOrigin, closeNamedOrigin } from "../../../src/modules/host/named-publication-runtime.ts"
import { createMutationQueue } from "../../../src/modules/host/mutation-queue.ts"
import type { Plugin } from "vite"
import { admitsAgentCommand } from "../../../src/modules/host/termux-agent-contract.ts"
import { reportDashboardOwnedEvent } from "../../../src/modules/host/dashboard-telemetry-history.ts"
import { createTermuxAdminContext, parseTermuxAdminBody, type TermuxAdminContext } from "./termux-admin-context.ts"
import { readTermuxAdmin } from "./termux-admin-read.ts"
import { runTermuxAdminAction } from "./termux-admin-action.ts"
import { TermuxDeleteRefused } from "../../../src/modules/host/termux-file-roots.ts"

/**
 * H3 explicit typed admin operations for the owner-approved trusted LAN.
 * No login dependency. Never accepts shell programs, executable paths,
 * system-service PIDs, or general filesystem paths. Same-origin intent and
 * confirmation are separate from authentication.
 */
export function termuxAdminApi(context: TermuxAdminContext = createTermuxAdminContext()): Plugin {
  const hosts = new Set(["127.0.0.1:8787", "localhost:8787"])
  const origins = new Set(["http://127.0.0.1:8787", "http://localhost:8787"])
  const serialize = createMutationQueue()

  return {
    name: "pockethost-h3-typed-admin",
    apply: "serve",
    configureServer(server) {
      void restoreNamedOrigin().catch(() => console.warn("Named publication origin unavailable"))
      server.httpServer?.once("close", closeNamedOrigin)
      server.httpServer?.once("close", () => context.mqttExplorer.close())
      const mount = "/api/v1/termux-admin"
      const handle: PanelOwnerHandler = async (request, response) => {
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Content-Type-Options", "nosniff")
        response.setHeader("Content-Security-Policy", "default-src 'none'")
        response.setHeader("Content-Type", "application/json; charset=utf-8")
        const protectedEntry = hasRemotePanelOwnerSession(request)
        if ((!protectedEntry && (!hosts.has(request.headers.host ?? "") ||
            (request.headers.origin && !origins.has(request.headers.origin)))) ||
            request.headers["sec-fetch-site"] === "cross-site" ||
            !["127.0.0.1", "::ffff:127.0.0.1"].includes(request.socket.remoteAddress ?? "")) {
          response.statusCode = 403
          response.end(JSON.stringify({ error: "forbidden" }))
          return
        }
        const route = request.url?.split("?")[0]
        if (route !== "/") {
          response.statusCode = 404
          response.end("{}")
          return
        }
        if (request.method === "GET") {
          await readTermuxAdmin(request, response, context)
          return
        }
        const browserIntent = !!request.headers.origin && (protectedEntry || origins.has(request.headers.origin))
        const agentIntent = !protectedEntry && admitsAgentCommand({
          origin: request.headers.origin ?? "",
          intent: (request.headers["x-pockethost-intent"] as string | undefined) ?? "",
          agentIntent: (request.headers["x-pockethost-agent-intent"] as string | undefined) ?? "",
          fetchSite: (request.headers["sec-fetch-site"] as string | undefined) ?? "",
        })
        if (request.method !== "POST" ||
            !(browserIntent || agentIntent) ||
            request.headers["x-pockethost-intent"] !== "termux-admin" ||
            request.headers["content-type"]?.split(";")[0]?.trim() !== "application/json") {
          response.statusCode = 403
          response.end('{"error":"intent-required"}')
          return
        }
        let requestedAction: string | undefined
        let requestedName: string | undefined
        try {
          const input = await parseTermuxAdminBody(request)
          requestedAction = input.action
          requestedName = input.name
          // The LAN gateway marks every proxied request. Only an explicit
          // on-device browser choice may change the host's security policy.
          if (input.action === "hosting-security-policy" &&
              (protectedEntry || !browserIntent || request.headers["x-pockethost-lan-proxy"] !== undefined)) {
            response.statusCode = 403
            response.end('{"error":"local-host-policy-required"}')
            return
          }
          const result = await serialize(() => runTermuxAdminAction(input, context, protectedEntry))
          if (["restic", "restic-system", "snapshot"].includes(input.action ?? "")) {
            if (input.name === "backup" || input.name === "create")
              reportDashboardOwnedEvent("owned-backup-created")
            if (input.name === "restore")
              reportDashboardOwnedEvent("owned-backup-restored")
          }
          response.end(JSON.stringify(result))
        } catch (error) {
          if (error instanceof PanelLocalOnlyOperation) {
            response.statusCode = 403
            response.end('{"error":"local-panel-required"}')
            return
          }
          response.statusCode = 409
          if (requestedAction === "full-file" && error instanceof TermuxDeleteRefused) {
            response.end(JSON.stringify({ error: "operation-failed-or-refused", reason: error.reason }))
          } else if (requestedAction === "package" || requestedAction === "package-preview") {
            // Fixed diagnostic only; never return APT stderr, URLs or host paths.
            const stderr = error && typeof error === "object" && "stderr" in error && typeof error.stderr === "string" ? error.stderr : ""
            const reason = /failed to fetch[^\n]*\b404\b/i.test(stderr) ? "apt-download-not-found" : "unconfirmed"
            response.end(JSON.stringify({ error: "operation-failed-or-refused", reason }))
          } else if (requestedAction === "ssh-server") {
            const message = error instanceof Error ? error.message : ""
            const reason = message === "SSH port already in use" ? "port-in-use" :
              message === "SSH port availability unverified" ? "port-unverified" :
              message === "SSH listener did not open" ? "listener-closed" : "unconfirmed"
            response.end(JSON.stringify({ error: "operation-failed-or-refused", reason }))
          } else if (requestedAction === "github-account" && requestedName === "review-static" &&
              error instanceof RangeError && error.message === "Choose a directory with a nonempty index.html") {
            // Fixed actionable reason; no raw provider errors or source content.
            response.end(JSON.stringify({ error: "operation-failed-or-refused", reason: "static-output-required" }))
          } else if (requestedAction === "service-create") {
            // A fixed diagnostic only. Never expose host paths, source,
            // stack traces, process details or arbitrary error messages.
            const message = error instanceof Error ? error.message : ""
            const reason = message.includes("quota reached") ? "capacity" :
              message === "Service name or log directory already exists" ? "name-in-use" :
              message === "Termux runtime unavailable" ? "runtime-unavailable" :
              message === "Managed worker inventory unverified" ||
              message === "Untrusted Termux service directory" ? "storage-unverified" :
              "unconfirmed"
            response.end(JSON.stringify({ error: "operation-failed-or-refused", reason }))
          } else {
            response.end('{"error":"operation-failed-or-refused"}')
          }
        }
      }
      server.middlewares.use(mount, handle)
    },
  }
}

