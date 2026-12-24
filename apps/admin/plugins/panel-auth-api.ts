import type { IncomingMessage, ServerResponse } from "node:http"
import { remotePanelPilot } from "./remote-panel-pilot.ts"
import { searchForWorkspaceRoot, type Plugin } from "vite"
import { PanelAuth } from "../../../src/modules/host/panel-auth.ts"
import { PanelApproval } from "../../../src/modules/host/panel-auth-approval.ts"
import { createPanelAuthBoundary, hasPanelOwnerSession, hasRemotePanelOwnerSession, PANEL_SHARED_BROWSER_FILES } from "../../../src/modules/host/panel-auth-http.ts"
import { productionPanelAccountDirectory } from "../../../src/modules/host/panel-auth-local.ts"
import { startLocalAdminGateway } from "../../../src/modules/host/lan-control.mjs"
import { readPanelSessionCookie, withoutPanelSessionCookie } from "../../../src/modules/host/panel-auth-cookies.ts"
import { terminalSocketPath } from "../../../src/modules/host/termux-terminal.ts"
import { protectPanelFrame } from "../../../src/modules/host/panel-frame-policy.ts"

export function createPanelAuthPlugin(directory = productionPanelAccountDirectory, port = 8787) {
  let auth: PanelAuth | undefined
  let boundary: ReturnType<typeof createPanelAuthBoundary> | undefined
  const plugin: Plugin = {
    name: "pockethost-panel-auth",
    apply: "serve",
    enforce: "pre",
    config(config) {
      // Preserve Vite's normal workspace access and explicitly admit the same
      // reviewed browser contracts before any importer has been transformed.
      return {
        server: {
          fs: {
            allow: [
              ...(config.server?.fs?.allow ?? [searchForWorkspaceRoot(config.root ?? process.cwd())]),
              ...PANEL_SHARED_BROWSER_FILES,
            ],
          },
        },
      }
    },
    configureServer(server) {
      const accountDirectory = directory()
      auth = new PanelAuth(accountDirectory)
      remotePanelPilot.observe(server, port)
      remotePanelPilot.bindPanelAuth(auth)
      let localGateway: Awaited<ReturnType<typeof startLocalAdminGateway>> | undefined
      let closed = false
      boundary = createPanelAuthBoundary(auth, port, () => !!localGateway && !closed, new PanelApproval(accountDirectory))
      server.httpServer?.once("listening", () => {
        void startLocalAdminGateway(port).then(async gateway => {
          if (closed) await gateway.close()
          else localGateway = gateway
        }).catch(() => console.warn("Local administrator origin unavailable"))
      })
      server.httpServer?.once("close", () => {
        closed = true
        void localGateway?.close().catch(() => console.warn("Local administrator origin close unconfirmed"))
      })
      server.middlewares.use((request, response, next) => {
        protectPanelFrame(response)
        if (hasRemotePanelOwnerSession(request)) { next(); return }
        void boundary!.middleware(request, response, next).catch(() => {
          if (response.headersSent) { response.destroy(); return }
          response.statusCode = 503
          response.setHeader("Cache-Control", "no-store")
          response.end('{"error":"panel-auth-unavailable"}')
        })
      })
      return () => {
        // Canonical APIs are registered before this. Do not let an unmatched
        // remote API request reach Vite's HTML or other development fallback.
        server.middlewares.use((request, response, next) => {
          if (!hasRemotePanelOwnerSession(request)) { next(); return }
          response.writeHead(404, { "Cache-Control": "no-store" }).end()
        })
      }
    },
  }

  function terminalBypass(request: IncomingMessage, response?: ServerResponse) {
    if (!auth || !boundary || hasRemotePanelOwnerSession(request)) return false
    const token = readPanelSessionCookie(request.headers.cookie)
    const development = boundary.localDevelopmentBinding(request)
    const audience = boundary.sessionAudience(request)
    if (response ? !hasPanelOwnerSession(request) : !boundary.terminalUpgradeAllowed(request))
      return false
    // ttyd is not the management session authority; never forward its cookie.
    const cookie = withoutPanelSessionCookie(request.headers.cookie)
    if (cookie) request.headers.cookie = cookie
    else delete request.headers.cookie
    if (!response) {
      // Existing upgraded streams must not survive activation or session revocation.
      const socket = request.socket
      const timer = setInterval(() => {
        if (!auth || (development ? auth.developmentBinding() !== development
          : !auth.authenticate(token, false, audience))) socket.destroy()
      }, 1000)
      timer.unref()
      socket.once("close", () => clearInterval(timer))
    }
    return undefined
  }

  // Match the exact installed Vite proxy target verified on A8. No TCP listener.
  const terminalTarget = { protocol: "http:", host: "localhost", hostname: "localhost", port: 80, socketPath: terminalSocketPath() }
  return { plugin, terminalBypass, terminalTarget }
}
