import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { createHostingRecoverySweep } from "../../src/modules/host/hosting-recovery-sweep.ts"
import { nodeOwnerAccess } from "../../src/modules/host/node-owner-access.ts"
import { configuredWorkflow, createPythonProjectHttpApi } from "../../src/modules/host/python-project-http.ts"
import { nodeProjectApi } from "./plugins/node-project-api.ts"
import { termuxReadOnlyApi } from "./plugins/host-snapshot-api.ts"
import { observabilityApi } from "./plugins/observability-api.ts"
import { internetConnectivityApi } from "./plugins/internet-connectivity-api.ts"
import { dashboardTelemetryApi } from "./plugins/dashboard-telemetry-api.ts"
import { shizukuCompanionApi } from "./plugins/shizuku-companion-api.ts"
import { remoteShellApi } from "./plugins/remote-shell-api.ts"
import { androidActionApi } from "./plugins/android-action-api.ts"
import { termuxToolsApi } from "./plugins/termux-tools-api.ts"
import { ownedSiteFleetApi } from "./plugins/site-fleet-api.ts"
import { networkAccessApi } from "./plugins/network-access-api.ts"
import { termuxAdminApi } from "./plugins/termux-admin-api.ts"

const recovery = createHostingRecoverySweep()
const registerRecovery = process.env.POCKETHOST_LAN_AUTOSTART === "1" ? recovery.register : undefined

export default defineConfig({
  plugins: [react(), tailwindcss(), termuxReadOnlyApi(), internetConnectivityApi(), dashboardTelemetryApi(), ownedSiteFleetApi(undefined, undefined, undefined, registerRecovery), nodeProjectApi(undefined, registerRecovery), observabilityApi(), shizukuCompanionApi(), remoteShellApi(),
    androidActionApi(), networkAccessApi({ recoverHosting: recovery.tick }), termuxToolsApi(), termuxAdminApi(), {
      name: "pockethost-owned-python-projects",
      apply: "serve",
      configureServer(server) {
        const workflow = configuredWorkflow()
        const access = nodeOwnerAccess(process.env.POCKETHOST_NODE_ACCESS_MODE, process.env.POCKETHOST_NODE_OWNER_TOKEN ?? "")
        if (workflow && access.authorized(process.env.POCKETHOST_NODE_OWNER_TOKEN)) registerRecovery?.({
          ids: () => workflow.recoveryIds(),
          recover: id => workflow.recover(id),
        })
        server.middlewares.use("/api/v1/python-projects", createPythonProjectHttpApi(workflow, access))
      },
    }],
  server: {
    host: "127.0.0.1",
    port: 8787,
    strictPort: true,
    proxy: {
      // Keep /terminal as a React page; proxy only ttyd iframe/WebSocket subpaths.
      "/terminal/": { target: "http://127.0.0.1:18798", changeOrigin: true, ws: true },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  define: {
    'import.meta.env.VITE_BASENAME': JSON.stringify(process.env.VITE_BASENAME || ''),
  }
})
