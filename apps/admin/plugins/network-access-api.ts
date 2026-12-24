import type { Plugin } from "vite"
import { panelHostingRecovery } from "../../../src/modules/host/hosting-recovery-sweep.ts"
import { createLanControl, createLanRecovery, availableLanInterfaces } from "../../../src/modules/host/lan-control.mjs"

/** Existing manual/automatic owned LAN listener control. */
export function networkAccessApi({
  autoStart = process.env.POCKETHOST_LAN_AUTOSTART !== "0",
  createController = createLanControl,
  interfaces = availableLanInterfaces,
  recoverHosting = panelHostingRecovery.tick,
} = {}): Plugin {
  const controller = createController({ mode: autoStart ? "auto" : "manual" })
  let ownerDisabled = false
  let closed = false
  let autoRetry: ReturnType<typeof setInterval> | undefined
  let starting = false
  let operation: Promise<unknown> | undefined
  let disableError: string | null = null

  function runOwned<T>(job: () => Promise<T>): Promise<T> {
    if (closed || operation) throw new Error("busy-or-closed")
    const result = Promise.resolve().then(job).finally(() => { operation = undefined })
    operation = result
    return result
  }

  async function disableOwned() {
    try {
      const state = await controller.disable()
      disableError = null
      return state
    } catch (error) {
      disableError = "owned-disable-failed"
      throw error
    }
  }

  let startFailures = 0
  let nextStartAttempt = 0

  // A TCP handshake alone does not prove that the original PocketHost
  // listeners still serve HTTP. Require the exact owned gateway response.
  async function probeGateway(bind: string, port: number): Promise<boolean> {
    try {
      const response = await fetch(`http://${bind}:${port}/.well-known/pockethost-lan-health`, {
        signal: AbortSignal.timeout(1800),
        cache: "no-store",
      })
      return response.status === 204 && response.headers.get("x-pockethost-lan-gateway") === "owned"
    } catch {
      return false
    }
  }

  const recoverOwnLan = createLanRecovery({
    controller,
    interfaces: () => interfaces(),
    canRecover: () => !ownerDisabled && !closed && !starting,
    check: async (bind) => {
      const checks = await Promise.all([probeGateway(bind, 18878), probeGateway(bind, 18879)])
      return checks.every(Boolean)
    },
    failureThreshold: 2,
    cooldownMs: 30000,
    maxCooldownMs: 300000,
  })

  function ensurePrivateLan() {
    if (
      !autoStart || ownerDisabled || closed || starting || operation || controller.status().enabled ||
      Date.now() < nextStartAttempt
    ) return
    const options = interfaces()
    const preferred = process.env.POCKETHOST_LAN_BIND
    // Without an explicit owner bind, never expose the login-free panel on
    // an arbitrary RFC1918 VPN or cellular interface.
    const selected = options.find((item) => item.address === preferred)
      ?? options.find((item) => item.name.startsWith("wlan"))
    if (!selected) return
    starting = true
    void runOwned(() => controller.enable(selected.address))
      .then(() => {
        startFailures = 0
        nextStartAttempt = 0
      })
      .catch(() => {
        startFailures += 1
        nextStartAttempt = Date.now() + Math.min(300000, 8000 * 2 ** Math.min(startFailures - 1, 6))
      })
      .finally(() => { starting = false })
  }
  const hosts = new Set(["127.0.0.1:8787", "localhost:8787"])
  const origins = new Set(["http://127.0.0.1:8787", "http://localhost:8787"])
  return {
    name: "pockethost-manual-lan-control",
    apply: "serve",
    configureServer(server) {
      // Restore on boot and after Wi-Fi comes up; do not seize an
      // existing listener. A manual disable wins until the next session.
      if (autoStart) {
        server.httpServer?.once("listening", () => {
          ensurePrivateLan()
          const canRecoverHosting = () => !closed && !ownerDisabled && controller.status().enabled &&
            interfaces().some(item => item.address === controller.status().bind)
          autoRetry = setInterval(() => {
            if (process.env.POCKETHOST_LAN_AUTOSTART === "1" && canRecoverHosting()) void recoverHosting(canRecoverHosting).catch(() => undefined)
            if (ownerDisabled || closed || starting || operation) return
            if (!controller.status().enabled) {
              ensurePrivateLan()
            } else {
              void runOwned(recoverOwnLan).catch(() => undefined)
            }
          }, 8000)
          autoRetry.unref?.()
        })
      }
      server.httpServer?.once("close", () => {
        closed = true
        if (autoRetry) clearInterval(autoRetry)
        // Stop admission first, then let the existing owned operation settle.
        // Recovery observes closed through canRecover and cannot re-enable afterward.
        void (async () => {
          try { await operation } catch { /* shutdown still owns cleanup */ }
          await disableOwned()
        })().catch(() => {
          server.config.logger.error("PocketHost owned LAN shutdown failed")
        })
      })
      server.middlewares.use("/api/v1/network-access", async (request, response) => {
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Content-Type-Options", "nosniff")
        response.setHeader("Content-Security-Policy", "default-src 'none'")
        response.setHeader("Content-Type", "application/json; charset=utf-8")
        const remote = request.socket.remoteAddress
        if (
          !hosts.has(request.headers.host ?? "") ||
          (request.headers.origin && !origins.has(request.headers.origin)) ||
          request.headers["sec-fetch-site"] === "cross-site" ||
          (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1")
        ) {
          response.statusCode = 403
          response.end(JSON.stringify({ error: "forbidden" }))
          return
        }
        const route = request.url?.split("?")[0] ?? ""
        if (route === "/" && request.method === "GET") {
          response.end(JSON.stringify({
            ...controller.status(),
            health: {
              ...recoverOwnLan.health(),
              lastError: disableError ?? recoverOwnLan.health().lastError,
              startupFailures: startFailures,
              nextStartAttemptAt: nextStartAttempt ? new Date(nextStartAttempt).toISOString() : null,
            },
          }))
          return
        }
        if (request.method !== "POST" || !["/enable", "/disable"].includes(route)) {
          response.statusCode = route === "/" ? 405 : 404
          response.end(JSON.stringify({ error: "not-found" }))
          return
        }
        if (
          !request.headers.origin ||
          !origins.has(request.headers.origin) ||
          request.headers["x-pockethost-intent"] !== "lan-control" ||
          request.headers["transfer-encoding"] !== undefined ||
          ![undefined, "0"].includes(request.headers["content-length"])
        ) {
          response.statusCode = 403
          response.end(JSON.stringify({ error: "action-not-authorized" }))
          return
        }
        try {
          if (route === "/enable") {
            // An authenticated LAN owner can disable its current listener, but may not move the exposure to another interface.
            if (request.headers["x-pockethost-lan-proxy"] !== undefined) {
              response.statusCode = 403
              response.end(JSON.stringify({ error: "network-binding-requires-local-control" }))
              return
            }
            const bind = request.headers["x-pockethost-lan-bind"]
            if (typeof bind !== "string") {
              response.statusCode = 400
              response.end(JSON.stringify({ error: "invalid-lan-interface" }))
              return
            }
            const state = await runOwned(() => controller.enable(bind))
            ownerDisabled = false
            disableError = null
            response.end(JSON.stringify(state))
          } else {
            if (closed || operation) throw new Error("busy-or-closed")
            ownerDisabled = true
            if (request.headers["x-pockethost-lan-proxy"] !== "1" || !controller.status().enabled) {
              // Loopback can receive a receipt only after owned close completes.
              response.end(JSON.stringify(await runOwned(disableOwned)))
            } else {
              // This response travels through the listener being closed.
              // Return acceptance and the actual current state, not a fictional
              // disabled snapshot. The existing independent readback remains required.
              const state = controller.status()
              const delivered = new Promise<void>(resolve => {
                const complete = () => {
                  response.off("finish", complete)
                  response.off("close", complete)
                  resolve()
                }
                response.once("finish", complete)
                response.once("close", complete)
              })
              void runOwned(async () => {
                await delivered
                await disableOwned()
              }).catch(() => {
                server.config.logger.error("PocketHost owned LAN disable failed")
              })
              response.statusCode = 202
              response.end(JSON.stringify(state))
            }
          }
        } catch {
          // Includes EADDRINUSE: never claim or stop a legacy gateway.
          response.statusCode = 409
          response.end(JSON.stringify({ error: "gateway-unavailable-or-not-owned" }))
        }
      })
    },
  }
}
