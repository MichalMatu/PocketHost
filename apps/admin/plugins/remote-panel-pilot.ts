import { execFileSync } from "node:child_process"
import { lstat, open, realpath } from "node:fs/promises"
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, join } from "node:path"
import type { ViteDevServer } from "vite"
import { CloudflareAccountHost } from "../../../src/modules/host/cloudflare-account.ts"
import type { PanelAuth } from "../../../src/modules/host/panel-auth.ts"
import { hasRemotePanelOwnerSession } from "../../../src/modules/host/panel-auth-http.ts"
import { createRemotePanelRuntime } from "../../../src/modules/host/remote-panel-runtime.ts"
import type { PanelOwnerHandler } from "../../../src/modules/host/panel-owner-mount.ts"

const pilotPort = 18881

async function verifiedBuiltDirectory() {
  const admin = process.cwd()
  if (basename(admin) !== "admin" || basename(join(admin, "..")) !== "apps") return null
  const sha = execFileSync("git", ["rev-parse", "HEAD"], { cwd: admin, timeout: 5000, encoding: "utf8" }).trim()
  if (!/^[a-f0-9]{40}$/.test(sha)) return null
  const release = join(homedir(), ".local", "state", "pockethost", "remote-panel-build", sha)
  if (await realpath(release) !== release) return null
  const stat = await lstat(release)
  if (!stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o077) !== 0) return null
  const marker = await open(join(release, "built-release.json"), constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const info = await marker.stat()
    if (!info.isFile() || info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0 || info.size < 1 || info.size > 1024) return null
    const saved: unknown = JSON.parse(await marker.readFile("utf8"))
    if (!saved || typeof saved !== "object" || !("sourceSha" in saved) || saved.sourceSha !== sha) return null
  } finally { await marker.close() }
  const dist = join(release, "dist")
  if (await realpath(dist) !== dist || !(await lstat(dist)).isDirectory()) return null
  return dist
}

const expectedOptIn = Buffer.from("pockethost-owner-pilot-v1\n")

/** Host-only scope. No browser/API control may create this opt-in. */
export function readOwnedRemotePilotOptIn(directory = join(dirname(homedir()), "pockethost-private")) {
  let fd: number | undefined
  try {
    const owner = process.getuid?.()
    const info = lstatSync(directory)
    if (owner === undefined || !info.isDirectory() || info.uid !== owner ||
        (info.mode & 0o077) !== 0 || realpathSync(directory) !== directory) return false
    fd = openSync(join(directory, "remote-panel-opt-in-v1"), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    const file = fstatSync(fd)
    if (!file.isFile() || file.uid !== owner || (file.mode & 0o077) !== 0 || file.size !== expectedOptIn.length)
      return false
    const actual = Buffer.alloc(expectedOptIn.length)
    return readSync(fd, actual, 0, actual.length, 0) === actual.length && actual.equals(expectedOptIn)
  } catch {
    return false
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}

export function isManagedPilotWorkspace(cwd = process.cwd()) {
  try {
    const owned = join(homedir(), "Projects", "PocketHost-Standalone", "apps", "admin")
    return process.platform === "android" && cwd === owned && realpathSync(cwd) === owned
  } catch {
    return false
  }
}

type PilotHostDependencies = Pick<Parameters<typeof createRemotePanelRuntime>[0], "readVerifiedPolicy" | "start">

export function createRemotePanelPilotPlugin(
  enabled = process.env.POCKETHOST_REMOTE_PANEL_ENABLED === "1" || (isManagedPilotWorkspace() && readOwnedRemotePilotOptIn()),
  injected?: PilotHostDependencies,
) {
  const runtime = createRemotePanelRuntime({
    enabled,
    ...(injected?.start ? { start: injected.start } : {}),
    readVerifiedPolicy: injected?.readVerifiedPolicy ?? (async () => {
      const builtAdminDirectory = await verifiedBuiltDirectory()
      if (!builtAdminDirectory) return null
      const policy = await new CloudflareAccountHost().loadVerifiedPanelPilotPolicy()
      return policy ? { ...policy, builtAdminDirectory, port: pilotPort } : null
    }),
  })
  let ready = false
  let panel: PanelAuth | undefined
  let dispatch: PanelOwnerHandler | undefined
  let reported = false
  function report(promise: ReturnType<typeof runtime.bindPanelAuth>) {
    void promise.then(handle => {
      if (!handle || reported) return
      reported = true
      console.info("PocketHost remote pilot loopback ready")
    }).catch(() => {
      console.warn("PocketHost remote pilot stays unavailable")
    })
  }
  function allowStartup() {
    if (!enabled || !ready || !panel || !dispatch) return
    report(runtime.bindPanelAuth(panel))
    report(runtime.bindSites(dispatch))
  }
  return {
    isEnabled: () => enabled,
    observe(server: ViteDevServer, localPort: number) {
      if (!enabled) return
      if (dispatch) throw new Error("Remote owner entry is already bound")
      dispatch = (request, response) => {
        if (!hasRemotePanelOwnerSession(request)) {
          response.writeHead(403).end()
          return
        }
        const path = (request.url ?? "").split("?")[0]
        // Use the canonical installed mounts. Never forward a general request
        // to the LAN listener or admit Vite/SPA middleware as an API.
        if (!server.middlewares.stack.some(({ route }) =>
          route.startsWith("/api/v1/") && (path === route || path?.startsWith(route + "/")))) {
          response.writeHead(404).end()
          return
        }
        // Equivalent to the existing LAN gateway after admission. The remote
        // origin, socket, signed Access assertion and owner cookie were checked
        // first; no public input can grant the process-local owner marker.
        const upstream = "127.0.0.1:" + localPort
        const headers: typeof request.headers = { ...request.headers, host: upstream }
        if (headers.origin) headers.origin = "http://" + upstream
        for (const name of Object.keys(headers)) {
          if (name.startsWith("cf-") || name.startsWith("x-forwarded-") ||
              name === "forwarded" || name === "x-pockethost-local-admin-proxy" ||
              name === "x-pockethost-agent-intent" || name === "x-pockethost-lan-bind") delete headers[name]
        }
        headers["x-pockethost-lan-proxy"] = "1"
        request.headers = headers
        server.middlewares(request, response, () => {
          if (!response.headersSent) response.writeHead(404).end()
        })
      }
      server.httpServer?.once("listening", () => { ready = true; allowStartup() })
      server.httpServer?.once("close", () => {
        ready = false
        void runtime.close().catch(() => console.warn("PocketHost remote pilot close unconfirmed"))
      })
    },
    bindPanelAuth(auth: PanelAuth) {
      if (!enabled) return
      if (panel && panel !== auth) throw new Error("Remote pilot PanelAuth owner changed")
      panel = auth
      allowStartup()
    },

  }
}

export const remotePanelPilot = createRemotePanelPilotPlugin()
