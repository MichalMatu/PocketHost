import { RemoteHostingPublicationRefusal, bindRemoteHostingReader } from "../../../src/modules/host/remote-panel-hosting-read.ts"
import type { createMutationQueue } from "../../../src/modules/host/mutation-queue.ts"
import { readNodeProjectJson as readJson } from "../../../src/modules/host/node-project-http-body.ts"
import { HOSTING_INSTALLED_LIMIT } from "../../../src/shared/hosting-capacity.ts"
import type { IncomingMessage } from "node:http"
import type { NodeProjectHost } from "../../../src/modules/host/node-project-host.ts"
import type { NodeRunitHost } from "../../../src/modules/host/node-runit-host.ts"
import type { NodeProjectBackupHost } from "../../../src/modules/host/node-project-backup-host.ts"
import type { NodeProjectDataSnapshots } from "../../../src/modules/host/node-project-data-snapshot.ts"
import type { QuickTunnelRegistryController } from "../../../src/modules/host/quick-tunnel-session.mjs"
import type { nodeOwnerAccess } from "../../../src/modules/host/node-owner-access.ts"
import { readNodeTraffic } from "../../../src/modules/host/traffic-runtime.ts"
import { namedSnapshot } from "../../../src/modules/host/named-publication-runtime.ts"
import { readMigrationArchives } from "./node-backup-action.ts"

type ReadContext = {
  route: string; id: string | undefined; op: string | undefined; snap: RegExpExecArray | null
  request: IncomingMessage; access: ReturnType<typeof nodeOwnerAccess>; ownerAuthorized: (request: IncomingMessage) => boolean
  host: NodeProjectHost; publications: QuickTunnelRegistryController; publicEnabled: boolean
  runtime: NodeRunitHost | null; nodeBackup: NodeProjectBackupHost | null; backupEnabled: boolean
  reviewData: (id: string) => unknown; dataSnapshots: NodeProjectDataSnapshots | null
  runtimeReport: (id: string) => unknown; executionEnabled: boolean
  dependencyReview: (id: string) => unknown; dependencyInstallEnabled: boolean
  buildReview: (id: string) => unknown; buildEnabled: boolean
}
export async function readNodeProjectRoute({ route, id, op, snap, request, access, ownerAuthorized, host, publications, publicEnabled, runtime, nodeBackup, backupEnabled, reviewData, dataSnapshots, runtimeReport, executionEnabled, dependencyReview, dependencyInstallEnabled, buildReview, buildEnabled }: ReadContext) {
  return route === "/owner-session" ?
              { configured: access.configured, authorized: ownerAuthorized(request), mode: access.mode } :
              route === "/" ? { projects: host.list(), accessMode: access.mode } :
              route === "/publication" ? { publications: await publications.statuses(), limit: HOSTING_INSTALLED_LIMIT, enabled: publicEnabled, named: await namedSnapshot("node", publicEnabled) } :
              id && op === "publication" ? { publication: await publications.status(host.inspect(id).id), enabled: publicEnabled, named: await namedSnapshot("node", publicEnabled) } :
              route === "/toolchain" ? { toolchain: await runtime!.readToolVersions() } :
              route === "/registry" ? { registries: runtime!.registryProjection() } :
              route === "/backup" ? { backup: nodeBackup!.status(), backupsEnabled: backupEnabled } :
              route === "/backup/migration" ? { archives: readMigrationArchives(), enabled: backupEnabled } :
              route === "/backup/snapshots" ? {
                snapshots: (await nodeBackup!.snapshots()).map(({ id, time, logicalBytes }) => ({ id, time, logicalBytes })),
              } :
              id && !op ? { project: host.inspect(id) } :
              id && op === "traffic" ? readNodeTraffic(runtime!, id, request.url) :
              id && op === "releases" ? { releases: host.candidates(id) } :
              id && op === "data-scope" ? reviewData(id) :
              id && op === "data-snapshots" ? {
                snapshots: dataSnapshots!.listSnapshots(id),
                verification: "metadata-only",
                snapshotCreationEnabled: backupEnabled,
                snapshotRestoreEnabled: backupEnabled,
              } :
              id && op === "verify" && snap ? {
                verification: dataSnapshots!.verifySnapshot(id, snap[2]!),
              } :
              id && op === "runtime" ? { runtime: runtimeReport(id), executionEnabled } :
              id && op === "plan" ? { plan: await runtime!.previewForRead(id), executionEnabled } :
              id && op === "dependency-review" ? {
                review: dependencyReview(id), dependencyInstallEnabled,
              } :
              id && op === "build-review" ? {
                review: buildReview(id), buildEnabled,
              } :
              id && op === "rollback-preview" ? {
                rollbackPreview: runtime!.rollbackPreview(id),
              } :
              id && op === "logs" ? { logs: runtime!.logs(id) } :
              id && op === "preview" ? { preview: await runtime!.previewLocalResponse(id) } :
              id && op === "source" ? { source: host.candidateSourceReadback(id) } :
              id && op === "health" ? { health: await runtime!.health(id) } : null
}

export const applyNodeCreate = (owner: NodeProjectHost, input: unknown) => {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).join(",") !== "name") throw new RangeError("Invalid project")
    return { project: owner.create((input as { name: unknown }).name) }
  }

export class NodePublicationBlocksRuntime extends Error {}

type RemoteNodeContext = {
  host: NodeProjectHost; runtime: NodeRunitHost
  serial: ReturnType<typeof createMutationQueue>
  runtimeReport: (id: string) => unknown
  executionEnabled: boolean
  requireRuntimeUnpublished: (id: string) => Promise<void>
  applyNodeStartStop: (id: string, operation: "start" | "stop", input: unknown) => Promise<unknown>
}
/** Bind the same verified runtime operations and owner-safe read projection for remote access. */
export function bindNodeRemoteReader({ host, runtime, serial, runtimeReport, executionEnabled, requireRuntimeUnpublished, applyNodeStartStop }: RemoteNodeContext) {
  return bindRemoteHostingReader("node", {
    list: () => host.list(),
    detail: id => host.inspect(id),
    create: async request => {
      const input = await readJson(request, 1024)
      return serial(async () => applyNodeCreate(host, input))
    },
    runtime: id => ({ runtime: runtimeReport(id), executionEnabled }),
    plan: async id => ({ plan: await runtime.previewForRead(id), executionEnabled }),
    health: async id => ({ health: await runtime.health(id) }),
    releases: id => ({ releases: host.candidates(id).map(item => {
      const { id, sourceIntegrity, active, candidate, previousCandidate, dependencyPlan } = item
      const { packageName, packageVersion, dependencyCount, status } = dependencyPlan
      return { id, sourceIntegrity, active, candidate, previousCandidate,
        dependencyPlan: { packageName, packageVersion, dependencyCount, status } }
    }) }),
    ...(executionEnabled ? { lifecycle: async (request, id, operation) => {
      const input = await readJson(request, 1024)
      return serial(async () => {
        try { await requireRuntimeUnpublished(id) }
        catch (error) {
          if (error instanceof NodePublicationBlocksRuntime)
            throw new RemoteHostingPublicationRefusal("node-publication-blocks-runtime")
          throw error
        }
        return applyNodeStartStop(id, operation, input)
      })
    } } : {}),
  })
}
