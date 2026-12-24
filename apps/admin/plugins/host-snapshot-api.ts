import type { PanelOwnerHandler } from "../../../src/modules/host/panel-owner-mount.ts"
import { hasRemotePanelOwnerSession } from "../../../src/modules/host/panel-auth-http.ts"
import type { Plugin } from "vite"
import { readHostSnapshot } from "../../../src/modules/host/host-snapshot.ts"

/** DEV-only, loopback-only read-only API. There are no mutation endpoints. */
export function termuxReadOnlyApi(readSnapshot: typeof readHostSnapshot = readHostSnapshot): Plugin {
  const allowedHosts = new Set(["127.0.0.1:8787", "localhost:8787"])
  const allowedOrigins = new Set(["http://127.0.0.1:8787", "http://localhost:8787"])
  return {
    name: "pockethost-read-only-host",
    apply: "serve",
    configureServer(server) {
      const mount = "/api/v1/host/snapshot"
      const handle: PanelOwnerHandler = (request, response) => {
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Content-Type-Options", "nosniff")
        response.setHeader("Content-Security-Policy", "default-src 'none'")
        const host = request.headers.host || ""
        const origin = request.headers.origin
        const fetchSite = request.headers["sec-fetch-site"]
        const remote = request.socket.remoteAddress
        if (
          (!hasRemotePanelOwnerSession(request) && (!allowedHosts.has(host) || (origin && !allowedOrigins.has(origin)))) ||
          fetchSite === "cross-site" ||
          (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1")
        ) {
          response.statusCode = 403
          response.end()
          return
        }
        if (request.url?.split("?")[0] !== "/") {
          response.statusCode = 404
          response.end()
          return
        }
        if (request.method !== "GET") {
          response.setHeader("Allow", "GET")
          response.statusCode = 405
          response.end()
          return
        }
        try {
          response.setHeader("Content-Type", "application/json; charset=utf-8")
          response.statusCode = 200
          response.end(JSON.stringify(readSnapshot()))
        } catch {
          response.statusCode = 503
          response.end()
        }
      }
      server.middlewares.use(mount, handle)
    },
  }
}
