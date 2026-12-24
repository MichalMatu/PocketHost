import { hostingCatalogReadFailure } from "../../../src/modules/host/hosting-catalog-inventory.ts"
import { applyNodeCreate, bindNodeRemoteReader, NodePublicationBlocksRuntime, readNodeProjectRoute } from "./node-project-read-route.ts"
import type { PanelOwnerHandler } from "../../../src/modules/host/panel-owner-mount.ts"
import { hasRemotePanelOwnerSession } from "../../../src/modules/host/panel-auth-http.ts"
import { serveNamedPublications } from "../../../src/modules/host/named-publication-http.ts"
import { hasNamedPublication } from "../../../src/modules/host/named-publication-runtime.ts"
import { createMutationQueue, createSourceAcquisitionQueue } from "../../../src/modules/host/mutation-queue.ts"
import { requireRetirementUnpublished } from "../../../src/modules/host/hosting-retirement-publication.ts"
import { nodeReleaseReviews } from "./node-release-reviews.ts"
import { DetachedQuickTunnelRegistry, type QuickTunnelRegistryController } from "../../../src/modules/host/quick-tunnel-session.mjs"
import { nodeOwnerAccess } from "../../../src/modules/host/node-owner-access.ts"
import { createSqliteReadApi } from "./node-sqlite-api.ts"
import { NodeProjectHost } from "../../../src/modules/host/node-project-host.ts"
import { reviewNodeGithubPreview } from "./node-github-preview.ts"
import { githubAccount } from "../../../src/modules/host/github-account.ts"
import { LOCAL_NODE_ARTIFACT_MEDIA, stageNodeGithubArtifact, stageNodeLocalArtifact } from "../../../src/modules/host/node-github-artifact-http.ts"
import { NodeRunitHost } from "../../../src/modules/host/node-runit-host.ts"
import { nodeLanPort } from "../../../src/modules/host/node-lan-ports.ts"
import { NodeDependencyPreparer } from "../../../src/modules/host/node-dependency-preparer.ts"
import { NodeBuildPreparer } from "../../../src/modules/host/node-build-preparer.ts"
import { NodeProjectBackupHost } from "../../../src/modules/host/node-project-backup-host.ts"
import { runNodeBackupAction, runNodeDataAction, runNodeDataProvision } from "./node-backup-action.ts"
import { NodeProjectDataScope, reviewNodeDataOfflinePrerequisites } from "../../../src/modules/host/node-project-data-scope.ts"
import { NodeProjectDataSnapshots } from "../../../src/modules/host/node-project-data-snapshot.ts"
import { reportDashboardOwnedEvent } from "../../../src/modules/host/dashboard-telemetry-history.ts"
import path from "path"
import os from "node:os"
import type { IncomingMessage } from "node:http"
import type { Plugin } from "vite"
import { nodeArchiveAccess, serveRetainedArchives } from "../../../src/modules/host/hosting-retained-archive-http.ts"
import { readNodeProjectJson as readJson, nodeProjectRefusal as refusal, stageNodeProject } from "../../../src/modules/host/node-project-http-body.ts"
import { serveRecoverySettings } from "../../../src/modules/host/hosting-recovery-http.ts"
import { serveProjectBackups } from "../../../src/modules/host/hosting-project-backup-http.ts"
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
      const acquireSource = createSourceAcquisitionQueue(serial)
      const requireRuntimeUnpublished = async (id: string) => {
        const publication = await publications.status(id)
        if (!["stopped", "failed"].includes(publication.state))
          throw new NodePublicationBlocksRuntime("Check publication before changing runtime")
      }
      const applyNodeStartStop = async (id: string, operation: "start" | "stop", input: unknown) => {
        if (!input || typeof input !== "object" || Array.isArray(input) ||
            Object.keys(input).join(",") !== "approved" || (input as { approved: unknown }).approved !== true)
          throw new RangeError("Missing explicit runtime approval")
        return { runtime: await (operation === "start" ? runtime!.start(id, true) : runtime!.stop(id, true)) }
      }
      if (host && runtime) {
        const detach = bindNodeRemoteReader({
          host, runtime, serial, runtimeReport, executionEnabled, requireRuntimeUnpublished, applyNodeStartStop,
        })
        server.httpServer?.once("close", detach)
      }
      if (host && runtime && executionEnabled && access.authorized(process.env.POCKETHOST_NODE_OWNER_TOKEN)) {
        registerPanelHostingRecovery("node", {
          ids: () => host.list().map(project => project.id),
          recover: id => serial(() => runtime.recover(id)),
        })
      }
      const nodeMount = "/api/v1/node-projects"
      const handleNodeProjects: PanelOwnerHandler = async (request, response) => {
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Content-Type-Options", "nosniff")
        response.setHeader("Content-Security-Policy", "default-src 'none'")
        response.setHeader("Content-Type", "application/json; charset=utf-8")
        const origin = request.headers.origin
        const remote = request.socket.remoteAddress
        const verifiedRemote = hasRemotePanelOwnerSession(request)
        const browserIntent = Boolean(origin && (verifiedRemote || origins.has(origin)))
        if ((!verifiedRemote && (!hosts.has(request.headers.host ?? "") || (origin && !origins.has(origin)))) ||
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
        const archives = nodeArchiveAccess(nodeRoot, roots, executionEnabled, (id, approval) => runtime!.removeProject(id, approval))
        if (await serveProjectBackups(request, response, {
          kind: "node", authorized: ownerAuthorized(request), enabled: backupEnabled && executionEnabled,
          intent: "owned-node-project", serialize: serial, capture: archives.backup!,
        })) return
        if (await serveRetainedArchives(request, response, ownerAuthorized(request), {
          ...archives, serialize: serial, readQuick: key => publications.status(key),
        })) return
        const route = request.url?.split("?")[0] ?? ""
        const match = /^\/(node-[a-f0-9]{32})(?:\/(releases|stage|stage-artifact|restore-candidate|remove|runtime|plan|logs|deploy|start|stop|restart|rollback|check-build|preview|source|health|dependency-review|resolve-lock|install-dependencies|build-review|build|rollback-preview|data-scope|data-snapshots|traffic|publication|publish-public|unpublish-public))?$/.exec(route)
        const snap = /^\/(node-[a-f0-9]{32})\/data-snapshots\/(snapshot-[a-f0-9]{32})\/(verify|restore)$/.exec(route)
        const id = match?.[1] ?? snap?.[1]
        const op = match?.[2] ?? snap?.[3]
        if ((request.method === "GET" || request.method === "HEAD") &&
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
        if ((request.method === "GET" || request.method === "HEAD")) {
          try {
            const data = await readNodeProjectRoute({ route, id, op, snap, request, access, ownerAuthorized, host, publications, publicEnabled, runtime, nodeBackup, backupEnabled, reviewData, dataSnapshots, runtimeReport, executionEnabled, dependencyReview, dependencyInstallEnabled, buildReview, buildEnabled })
            if (!data) response.statusCode = 404
            else response.statusCode = 200
            response.end(JSON.stringify(data ?? { error: "not-found" }))
          } catch {
            response.statusCode = 409
            response.end(JSON.stringify(hostingCatalogReadFailure("node-project-state-unavailable", route === "/" && ownerAuthorized(request) ? () => host.catalogInventory() : undefined)))
          }
          return
        }
        const create = request.method === "POST" && route === "/"
        const githubPreview = request.method === "POST" && route === "/github/preview"
        const stage = request.method === "POST" && !!id && op === "stage"
        const stageArtifact = request.method === "POST" && !!id && op === "stage-artifact"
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
        if (!create && !githubPreview && !stage && !stageArtifact && !restore && !remove && !deploy && !start && !stop &&
            !restart && !rollback && !checkBuild && !resolveLock && !installDependencies && !executeBuild &&
            !backupOp && !dataAction && !publish && !unpublish) {
          response.statusCode = 404
          response.end('{"error":"not-found"}')
          return
        }
        if (!browserIntent ||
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
          if (stageArtifact && request.headers["content-type"] === LOCAL_NODE_ARTIFACT_MEDIA) {
            const result = await stageNodeLocalArtifact(request, (artifact, selection) =>
              serial(() => host.stageArtifact(id!, artifact, selection.expectedCandidate, selection.expectedRevision)))
            response.statusCode = 200
            response.end(JSON.stringify(result))
            return
          }
          // Read the bounded body before admission; state-dependent checks stay serialized.
          const input = await readJson(request, stage ? 1200 * 1024 : resolveLock ? 150 * 1024 : 1024)
          const result = stageArtifact ? await stageNodeGithubArtifact(input, (root, selection) =>
            acquireSource(id!, () => {
              const project = host.inspect(id!)
              if (project.candidateRelease !== selection.expectedCandidate || project.deploymentCount !== selection.expectedRevision)
                throw new Error("Node candidate changed; reload before staging")
              return JSON.stringify(project)
            }, (commit) => githubAccount.stageNodeArtifact(host, root, id!, selection.expectedCandidate, selection.expectedRevision, selection, commit))) : await serial(async () => {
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
            if (!remove && (deploy || start || stop || restart || rollback))
              await requireRuntimeUnpublished(id!)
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
            if (start || stop) return applyNodeStartStop(id!, start ? "start" : "stop", input)
            if (deploy || restart || rollback) {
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
              return { runtime: rollback ? await runtime!.rollback(id!, true) : await runtime!.restart(id!, true) }
            }
            if (remove) {
              const body = input
              return runtime!.removeProject(id!, body)
            }
            if (restore) {
              if (!input || typeof input !== "object" || Array.isArray(input) ||
                  !["expectedCandidate,expectedRevision", "expectedCandidate,expectedRevision,release"].includes(Object.keys(input).sort().join(",")))
                throw new RangeError("Invalid candidate restore revision")
              const body = input as Record<string, unknown>
              if (typeof body.expectedCandidate !== "string" ||
                  !/^r-[a-f0-9]{32}$/.test(body.expectedCandidate) ||
                  !Number.isSafeInteger(body.expectedRevision) ||
                  (body.expectedRevision as number) < 1 ||
                  (body.expectedRevision as number) > 30 ||
                  (body.release !== undefined && (typeof body.release !== "string" || !/^r-[a-f0-9]{32}$/.test(body.release))))
                throw new RangeError("Invalid candidate restore revision")
              return { project: host.restoreCandidate(
                id!, body.expectedCandidate, body.expectedRevision as number, body.release as string | undefined,
              ) }
            }
            if (create) return applyNodeCreate(host, input)
            return stageNodeProject(host, id!, input)
          })
          if (backupOp === "create") reportDashboardOwnedEvent("owned-backup-created")
          if (backupOp === "restore") reportDashboardOwnedEvent("owned-backup-restored")
          if (deploy) reportDashboardOwnedEvent("owned-release-published")
          if (rollback) reportDashboardOwnedEvent("owned-release-rolled-back")
          response.statusCode = create ? 201 : 200
          response.end(JSON.stringify(result))
        } catch (error) {
          response.statusCode = error instanceof RangeError || error instanceof SyntaxError ? 400 : 409
          response.end(JSON.stringify({ error: error instanceof NodePublicationBlocksRuntime ? "node-publication-blocks-runtime" :
            refusal(error, !!stage, response.statusCode === 400) }))
        }
      }
      server.middlewares.use(nodeMount, handleNodeProjects)
    },
  }
}

