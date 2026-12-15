import { serveNamedPublications } from "../../../src/modules/host/named-publication-http.ts"
import { hasNamedPublication, namedSnapshot } from "../../../src/modules/host/named-publication-runtime.ts"
import { createMutationQueue } from "../../../src/modules/host/mutation-queue.ts"
import { requireRetirementUnpublished } from "../../../src/modules/host/hosting-retirement-publication.ts"
import { nodeReleaseReviews } from "./node-release-reviews.ts"
import { DetachedQuickTunnelRegistry, type QuickTunnelRegistryController } from "../../../src/modules/host/quick-tunnel-session.mjs"
import { nodeOwnerAccess } from "../../../src/modules/host/node-owner-access.ts"
import { createSqliteReadApi } from "./node-sqlite-api.ts"
import { readNodeTraffic } from "../../../src/modules/host/traffic-runtime.ts"
import { NodeProjectHost } from "../../../src/modules/host/node-project-host.ts"
import { reviewNodeGithubPreview } from "./node-github-preview.ts"
import { NodeRunitHost } from "../../../src/modules/host/node-runit-host.ts"
import { nodeLanPort } from "../../../src/modules/host/node-lan-ports.ts"
import { NodeDependencyPreparer } from "../../../src/modules/host/node-dependency-preparer.ts"
import { NodeBuildPreparer } from "../../../src/modules/host/node-build-preparer.ts"
import { NodeProjectBackupHost } from "../../../src/modules/host/node-project-backup-host.ts"
import { runNodeBackupAction, runNodeDataAction, readMigrationArchives, runNodeDataProvision } from "./node-backup-action.ts"
import { NodeProjectDataScope, reviewNodeDataOfflinePrerequisites } from "../../../src/modules/host/node-project-data-scope.ts"
import { NodeProjectDataSnapshots } from "../../../src/modules/host/node-project-data-snapshot.ts"
import { reportDashboardOwnedEvent } from "../../../src/modules/host/dashboard-telemetry-history.ts"
import path from "path"
import os from "node:os"
import type { IncomingMessage } from "node:http"
import type { Plugin } from "vite"
import { readNodeProjectJson as readJson } from "../../../src/modules/host/node-project-http-body.ts"
import { serveRecoverySettings } from "../../../src/modules/host/hosting-recovery-http.ts"
import { registerPanelHostingRecovery } from "../../../src/modules/host/hosting-recovery-sweep.ts"
/** Node hosting; LAN mutations require owner access. */
export function nodeProjectApi(roots?: { serviceRoot: string; logRoot: string; publications?: QuickTunnelRegistryController }): Plugin {
  const hosts = new Set(["127.0.0.1:8787", "localhost:8787"])
  const origins = new Set(["http://127.0.0.1:8787", "http://localhost:8787"])
  return {
    name: "pockethost-owned-node-projects-dev",
    apply: "serve",
    configureServer(server) {
      const enabled = process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV === "1" &&
        process.env.POCKETHOST_ENABLE_NODE_HOSTING_DEV === "1"
      const host = enabled ? new NodeProjectHost() : null
      const runtime = enabled ? new NodeRunitHost(undefined, roots?.serviceRoot, roots?.logRoot) : null
      const nodeBackup = enabled ? new NodeProjectBackupHost() : null
      const nodeData = enabled ? new NodeProjectDataScope() : null
      const dataSnapshots = enabled ? new NodeProjectDataSnapshots() : null
      const sqlite = nodeData && createSqliteReadApi(nodeData, id => runtime!.status(id))
      const executionEnabled = process.env.POCKETHOST_ENABLE_NODE_RUNTIME_DEV === "1"
      const publications = roots?.publications ?? new DetachedQuickTunnelRegistry({ kind: "node" })
      const publicEnabled = executionEnabled && (!roots || !!roots.publications) &&
        process.env.POCKETHOST_ENABLE_NODE_PUBLIC_DEV === "1"
      const runtimeReport = (id: string) => {
        const report = runtime!.status(id, true)
        return { ...report, lanPort: report.state === "running" ? nodeLanPort(report.port) : null }
      }
      const dependencyInstallEnabled = process.env.POCKETHOST_ENABLE_NODE_DEPENDENCIES_DEV === "1"
      const buildEnabled = process.env.POCKETHOST_ENABLE_NODE_BUILD_DEV === "1"
      const releaseInUse = (projectId: string, releaseId: string): boolean => {
        const current = runtime!.status(projectId)
        return current.state === "unknown" ||
          [current.activeRelease, current.lastGoodRelease, current.previousGoodRelease]
            .includes(releaseId)
      }
      const nodeRoot = path.join(os.homedir(), "PocketHost-NodeProjects")
      const preparer = enabled ? new NodeDependencyPreparer(
        host!, nodeRoot, releaseInUse,
      ) : null
      const builder = enabled ? new NodeBuildPreparer(
        host!, nodeRoot, releaseInUse,
      ) : null
      const { dependencyReview, buildReview } = nodeReleaseReviews(host, runtime, preparer, builder, releaseInUse)
      const reviewData = (id: string) => {
        const data = nodeData!.inspect(id)
        const recovery = reviewNodeDataOfflinePrerequisites(data, runtime!.status(id))
        return { data, recovery }
      }
      const backupEnabled = process.env.POCKETHOST_ENABLE_NODE_BACKUPS_DEV === "1"
      const access = nodeOwnerAccess(process.env.POCKETHOST_NODE_ACCESS_MODE,
        process.env.POCKETHOST_NODE_OWNER_TOKEN ?? "")
      const ownerAuthorized = (request: IncomingMessage) =>
        access.authorized(request.headers["x-pockethost-node-owner"], request)
      const serial = createMutationQueue()
      if (host && runtime && executionEnabled && access.authorized(process.env.POCKETHOST_NODE_OWNER_TOKEN)) {
        registerPanelHostingRecovery("node", {
          ids: () => host.list().map(project => project.id),
          recover: id => serial(() => runtime.recover(id)),
        })
      }
      server.middlewares.use("/api/v1/node-projects", async (request, response) => {
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Content-Type-Options", "nosniff")
        response.setHeader("Content-Security-Policy", "default-src 'none'")
        response.setHeader("Content-Type", "application/json; charset=utf-8")
        const origin = request.headers.origin
        const remote = request.socket.remoteAddress
        if (!hosts.has(request.headers.host ?? "") ||
            (origin && !origins.has(origin)) ||
            request.headers["sec-fetch-site"] === "cross-site" ||
            (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1")) {
          response.statusCode = 403
          response.end('{"error":"forbidden"}')
          return
        }
        if (!host) {
          response.statusCode = 404
          response.end('{"error":"node-projects-disabled"}')
          return
        }
        if (await serveNamedPublications(request, response, {
          kind: "node", authorized: ownerAuthorized(request), enabled: publicEnabled, intent: "owned-node-project", serialize: serial,
        })) return
        if (sqlite && await sqlite(request, response, ownerAuthorized(request))) return
        if (await serveRecoverySettings(request, response, {
          kind: "node", intent: "owned-node-project", authorized: ownerAuthorized(request), enabled: executionEnabled,
          settings: (id, change) => change === undefined ? runtime!.recoverySettings(id) : serial(() => runtime!.recoverySettings(id, change)),
        })) return
        const route = request.url?.split("?")[0] ?? ""
        const match = /^\/(node-[a-f0-9]{32})(?:\/(releases|stage|restore-candidate|remove|runtime|plan|logs|deploy|start|stop|restart|rollback|check-build|preview|source|health|dependency-review|resolve-lock|install-dependencies|build-review|build|rollback-preview|data-scope|data-snapshots|traffic|publication|publish-public|unpublish-public))?$/.exec(route)
        const snap = /^\/(node-[a-f0-9]{32})\/data-snapshots\/(snapshot-[a-f0-9]{32})\/(verify|restore)$/.exec(route)
        const id = match?.[1] ?? snap?.[1]
        const op = match?.[2] ?? snap?.[3]
        if (request.method === "GET" &&
            (route === "/publication" || op === "publication" || route === "/backup/snapshots" || route === "/backup/migration" || op === "data-scope" ||
              op === "data-snapshots" || op === "verify" ||
              op === "preview" || op === "source" ||
              op === "dependency-review" ||
             op === "build-review" || op === "rollback-preview") &&
            !ownerAuthorized(request)) {
          response.statusCode = 403
          response.end('{"error":"node-owner-required"}')
          return
        }
        if (request.method === "GET") {
          try {
            const data = route === "/owner-session" ?
              { configured: access.configured, authorized: ownerAuthorized(request), mode: access.mode } :
              route === "/" ? { projects: host.list(), accessMode: access.mode } :
              route === "/publication" ? { publications: await publications.statuses(), limit: 8, enabled: publicEnabled, named: await namedSnapshot("node", publicEnabled) } :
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
              id && op === "source" ? { source: host.candidateSource(id) } :
              id && op === "health" ? { health: await runtime!.health(id) } : null
            if (!data) response.statusCode = 404
            else response.statusCode = 200
            response.end(JSON.stringify(data ?? { error: "not-found" }))
          } catch {
            response.statusCode = 409
            response.end('{"error":"node-project-state-unavailable"}')
          }
          return
        }
        const create = request.method === "POST" && route === "/"
        const githubPreview = request.method === "POST" && route === "/github/preview"
        const stage = request.method === "POST" && !!id && op === "stage"
        const restore = request.method === "POST" && !!id && op === "restore-candidate"
        const remove = request.method === "POST" && !!id && op === "remove"
        const publish = request.method === "POST" && !!id && op === "publish-public"
        const unpublish = request.method === "POST" && !!id && op === "unpublish-public"
        const deploy = request.method === "POST" && !!id && op === "deploy"
        const start = request.method === "POST" && !!id && op === "start"
        const stop = request.method === "POST" && !!id && op === "stop"
        const restart = request.method === "POST" && !!id && op === "restart"
        const rollback = request.method === "POST" && !!id && op === "rollback"
        const checkBuild = request.method === "POST" && !!id && op === "check-build"
        const resolveLock = request.method === "POST" && !!id && op === "resolve-lock"
        const installDependencies = request.method === "POST" && !!id && op === "install-dependencies"
        const executeBuild = request.method === "POST" && !!id && op === "build"
        const backupOp = request.method === "POST" ? /^\/backup\/(create|restore|export|delete|migration-export|migration-restore)$/.exec(route)?.[1] : undefined
        const dataAction = request.method === "POST" && !!id && (op === "data-scope" || op === "data-snapshots" || !!snap && op === "restore")
        if (!create && !githubPreview && !stage && !restore && !remove && !deploy && !start && !stop &&
            !restart && !rollback && !checkBuild && !resolveLock && !installDependencies && !executeBuild &&
            !backupOp && !dataAction && !publish && !unpublish) {
          response.statusCode = 404
          response.end('{"error":"not-found"}')
          return
        }
        if (!origin || !origins.has(origin) ||
            request.headers["x-pockethost-intent"] !== "owned-node-project" ||
            !ownerAuthorized(request)) {
          response.statusCode = 403
          response.end('{"error":"mutation-not-authorized"}')
          return
        }
        try {
          if (githubPreview) {
            const body = await readJson(request, 1024)
            const preview = await reviewNodeGithubPreview(body)
            response.statusCode = 200
            response.end(JSON.stringify({ preview }))
            return
          }
          if ((backupOp || dataAction && op !== "data-scope") && !backupEnabled) throw new Error("Node backup mutations disabled")
          if (resolveLock && !dependencyInstallEnabled) throw new Error("Node dependency preparation disabled")
          if (installDependencies && !dependencyInstallEnabled) throw new Error("Node dependency installation disabled")
          if (executeBuild && !buildEnabled) throw new Error("Node build execution disabled")
          if ((deploy || start || stop || restart || rollback) && !executionEnabled) throw new Error("Node runtime activation disabled")
          // Read the bounded body before admission; state-dependent checks stay serialized.
          const input = await readJson(request, stage ? 1200 * 1024 : resolveLock ? 150 * 1024 : 1024)
          const result = await serial(async () => {
            if (publish || unpublish) {
              const body = input
              if (!body || typeof body !== "object" || Array.isArray(body) ||
                  Object.keys(body).join(",") !== "approved" || (body as { approved: unknown }).approved !== true)
                throw new RangeError("Explicit publication approval required")
              host.inspect(id!)
              if (publish && hasNamedPublication(id!)) throw new Error("Named publication is active")
              if (publish && (!publicEnabled || !await runtime!.publicationTarget(id!)))
                throw new Error("Node publication disabled or runtime unverified")
              return { publication: await (publish ? publications.start(id!) : publications.stop(id!)), enabled: publicEnabled }
            }
            if (remove) await requireRetirementUnpublished(id!, hasNamedPublication, key => publications.status(key))
            if (!remove && (deploy || start || stop || restart || rollback)) {
              const publication = await publications.status(id!)
              if (!["stopped", "failed"].includes(publication.state))
                throw new Error("Unpublish Node project before changing runtime")
            }
            if (dataAction) {
              if (op === "data-scope") return runNodeDataProvision(nodeData!, nodeRoot, runtime!, id!, input)
              return runNodeDataAction(dataSnapshots!, nodeRoot, runtime!, id!, snap?.[2], input)
            }
            if (backupOp) {
              const body = input
              return runNodeBackupAction(nodeBackup!, backupOp, body)
            }
            if (resolveLock) {
              return { lock: await preparer!.resolveLock(id!, input) }
            }
            if (installDependencies) {
              if (!input || typeof input !== "object" || Array.isArray(input))
                throw new RangeError("Invalid dependency installation approval")
              const body = input as Record<string, unknown>
              if (Object.keys(body).sort().join(",") !== "approved,release" ||
                  body.approved !== true || typeof body.release !== "string" ||
                  !/^r-[a-f0-9]{32}$/.test(body.release))
                throw new RangeError("Explicit pinned dependency installation approval required")
              const review = runtime!.reviewDependencySetup(id!)
              if (review.release !== body.release || review.status !== "review-required" ||
                  !review.installRequired || review.blockers.length > 0)
                throw new Error("Dependency plan blocked or changed before installation")
              const prepared = await preparer!.prepare(id!, body.release, true)
              const verified = preparer!.verifyPrepared(id!, body.release)
              if (verified.release !== prepared.release ||
                  verified.dependencyCount !== prepared.dependencyCount)
                throw new Error("Published Node dependency integrity mismatch")
              return { dependencies: { ...prepared, verified: true } }
            }
            if (executeBuild) {
              if (!input || typeof input !== "object" || Array.isArray(input))
                throw new RangeError("Invalid build approval")
              const body = input as Record<string, unknown>
              if (Object.keys(body).sort().join(",") !== "approved,release" ||
                  body.approved !== true || typeof body.release !== "string" ||
                  !/^r-[a-f0-9]{32}$/.test(body.release))
                throw new RangeError("Explicit pinned Node build approval required")
              const review = buildReview(id!)
              if (review.release !== body.release || review.status !== "ready-to-build" ||
                  !review.buildRequired || !review.dependenciesPrepared)
                throw new Error("Node build plan changed or is not ready")
              const published = await builder!.prepare(id!, body.release, true)
              const verified = builder!.verifyBuilt(id!, body.release)
              if (verified.release !== published.release ||
                  verified.entries !== published.entries || verified.bytes !== published.bytes)
                throw new Error("Node build artifact integrity mismatch")
              return { build: { ...published, verified: true } }
            }
            if (checkBuild) {
              if (!input || typeof input !== "object" || Array.isArray(input) ||
                  Object.keys(input).join(",") !== "release" ||
                  typeof (input as Record<string, unknown>).release !== "string")
                throw new RangeError("Invalid source syntax check")
              return { buildCheck: runtime!.checkBuild(
                id!, (input as { release: string }).release,
              ) }
            }
            if (deploy || start || stop || restart || rollback) {
              const requestBody = input
              if (!requestBody || typeof requestBody !== "object" || Array.isArray(requestBody))
                throw new RangeError("Invalid runtime approval")
              const body = requestBody as Record<string, unknown>
              if (deploy) {
                if (Object.keys(body).sort().join(",") !== "approved,release" ||
                    body.approved !== true || typeof body.release !== "string")
                  throw new RangeError("Missing explicit release approval")
                return { runtime: await runtime!.deploy(id!, body.release, true) }
              }
              if (Object.keys(body).join(",") !== "approved" || body.approved !== true)
                throw new RangeError("Missing explicit runtime approval")
              return { runtime: rollback ? await runtime!.rollback(id!, true) :
                restart ? await runtime!.restart(id!, true) :
                start ? await runtime!.start(id!, true) : await runtime!.stop(id!, true) }
            }
            if (remove) {
              const body = input
              return runtime!.removeProject(id!, body)
            }
            if (restore) {
              if (!input || typeof input !== "object" || Array.isArray(input) ||
                  Object.keys(input).sort().join(",") !== "expectedCandidate,expectedRevision")
                throw new RangeError("Invalid candidate restore revision")
              const body = input as Record<string, unknown>
              if (typeof body.expectedCandidate !== "string" ||
                  !/^r-[a-f0-9]{32}$/.test(body.expectedCandidate) ||
                  !Number.isSafeInteger(body.expectedRevision) ||
                  (body.expectedRevision as number) < 1 ||
                  (body.expectedRevision as number) > 30)
                throw new RangeError("Invalid candidate restore revision")
              return { project: host.restoreCandidate(
                id!, body.expectedCandidate, body.expectedRevision as number,
              ) }
            }
            if (create) {
              if (!input || typeof input !== "object" || Array.isArray(input) ||
                  Object.keys(input).join(",") !== "name") throw new RangeError("Invalid project")
              return { project: host.create((input as { name: unknown }).name) }
            }
            if (!input || typeof input !== "object" || Array.isArray(input)) {
              throw new RangeError("Invalid staged Node source")
            }
            const body = input as Record<string, unknown>
            if (![
                  "expectedCandidate,expectedRevision,packageJson,packageLock,serverSource",
                  "expectedCandidate,expectedRevision,extraFiles,packageJson,packageLock,serverSource",
                  "assetFiles,expectedCandidate,expectedRevision,packageJson,packageLock,serverSource",
                  "assetFiles,expectedCandidate,expectedRevision,extraFiles,packageJson,packageLock,serverSource",
                ].includes(Object.keys(body).sort().join(",")) ||
                (body.expectedCandidate !== null &&
                 (typeof body.expectedCandidate !== "string" ||
                  !/^r-[a-f0-9]{32}$/.test(body.expectedCandidate))) ||
                !Number.isSafeInteger(body.expectedRevision) ||
                (body.expectedRevision as number) < 0 ||
                (body.expectedRevision as number) > 30) {
              throw new RangeError("Invalid Node source revision")
            }
            return host.stage(id!, {
              packageJson: body.packageJson,
              packageLock: body.packageLock,
              serverSource: body.serverSource,
              ...(body.extraFiles === undefined ? {} : { extraFiles: body.extraFiles }),
              ...(body.assetFiles === undefined ? {} : { assetFiles: body.assetFiles }),
            }, body.expectedCandidate as string | null, body.expectedRevision as number)
          })
          if (backupOp === "create") reportDashboardOwnedEvent("owned-backup-created")
          if (backupOp === "restore") reportDashboardOwnedEvent("owned-backup-restored")
          if (deploy) reportDashboardOwnedEvent("owned-release-published")
          if (rollback) reportDashboardOwnedEvent("owned-release-rolled-back")
          response.statusCode = create ? 201 : 200
          response.end(JSON.stringify(result))
        } catch (error) {
          response.statusCode = error instanceof RangeError || error instanceof SyntaxError ? 400 : 409
          response.end(JSON.stringify({ error: response.statusCode === 400 ?
            "invalid-node-project-input" : "node-project-operation-refused" }))
        }
      })
    },
  }
}

