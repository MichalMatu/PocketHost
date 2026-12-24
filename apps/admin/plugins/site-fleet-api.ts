import { hostingCatalogReadFailure } from "../../../src/modules/host/hosting-catalog-inventory.ts"
import { serveNamedPublications } from "../../../src/modules/host/named-publication-http.ts"
import { hasNamedPublication, namedSnapshot } from "../../../src/modules/host/named-publication-runtime.ts"
import { createMutationQueue } from "../../../src/modules/host/mutation-queue.ts"
import { bindVerifiedPanelOwnerMount, type PanelOwnerHandler } from "../../../src/modules/host/panel-owner-mount.ts"
import { hasRemotePanelOwnerSession } from "../../../src/modules/host/panel-auth-http.ts"
import type { Plugin } from "vite"
import { serveRecoverySettings } from "../../../src/modules/host/hosting-recovery-http.ts"
import { serveProjectBackups } from "../../../src/modules/host/hosting-project-backup-http.ts"
import { registerPanelHostingRecovery } from "../../../src/modules/host/hosting-recovery-sweep.ts"
import { DetachedQuickTunnelRegistry, type QuickTunnelRegistryController } from "../../../src/modules/host/quick-tunnel-session.mjs"
import { readOwnedTraffic } from "../../../src/modules/host/traffic-runtime.ts"
import { SITE_LIMIT, SiteFleetHost } from "../../../src/modules/host/site-fleet-host.ts"
import { configurationTemplates, configurationTemplateInput, applyConfigurationTemplate } from "../../../src/modules/host/static-configuration-template.ts"
import { decodeSiteFolder, decodeSiteZip, MAX_UPLOAD_BYTES } from "../../../src/modules/sites/site-bundle.ts"
import { readOwnedStaticBody as body, readStaticCreationName } from "../../../src/modules/host/static-creation-http.ts"
import { reportDashboardOwnedEvent } from "../../../src/modules/host/dashboard-telemetry-history.ts"
import { githubAccount } from "../../../src/modules/host/github-account.ts"
import { githubStaticInstallInput, githubStaticUpdateInput, installInitialStaticRelease, type GithubStaticReader, type GithubStaticArtifactReader } from "../../../src/modules/host/static-initial-import.ts"

import { RetirementPublicationConflict as ActivePublicationConflict, requireRetirementUnpublished } from "../../../src/modules/host/hosting-retirement-publication.ts"

/**
 * H2: explicit user-created STATIC sites only. All writes require an
 * interactive same-origin intent; no process IDs, paths, commands or
 * external services are accepted as management targets.
 */
export function ownedSiteFleetApi(
  createFleet: () => SiteFleetHost = () => new SiteFleetHost(),
  reportEvent: typeof reportDashboardOwnedEvent = reportDashboardOwnedEvent,
  createPublication: () => QuickTunnelRegistryController = () => new DetachedQuickTunnelRegistry(),
  readNamed: typeof namedSnapshot = namedSnapshot,
  readGithub?: GithubStaticReader,
  bindRemoteSites?: (dispatch: PanelOwnerHandler) => void,
  readArtifact: GithubStaticArtifactReader = (repository, commit, directory, digest, consume) =>
    githubAccount.withStaticSourceArtifact(repository, commit, directory, digest, consume),
): Plugin {
  // Preserve the existing injected small-source reader for fixtures; native acquisition keeps the artifact owned until publish completes.
  const acquire: GithubStaticArtifactReader = readGithub
    ? async (repository, commit, directory, digest, consume) => consume(await readGithub(repository, commit, directory, digest))
    : readArtifact
  const hosts = new Set(["127.0.0.1:8787", "localhost:8787"])
  const origins = new Set(["http://127.0.0.1:8787", "http://localhost:8787"])
  return {
    name: "pockethost-owned-static-fleet-dev",
    apply: "serve",
    configureServer(server) {
      const enabled = process.env.POCKETHOST_ENABLE_OWNED_SITE_DEV === "1" &&
        process.env.POCKETHOST_ENABLE_USER_SITES_DEV === "1"
      const fleet = enabled ? createFleet() : null
      const publication = fleet ? createPublication() : null
      // Panel exit does not own or stop the detached publication worker.
      const serialize = createMutationQueue()
      let githubImportReading = false
      if (fleet) registerPanelHostingRecovery("static", {
        ids: () => fleet.list().map(project => project.id),
        recover: id => serialize(() => fleet.recover(id)),
      })
      const siteMount = "/api/v1/sites"
      const handleSites: PanelOwnerHandler = async (request, response) => {
        response.setHeader("Cache-Control", "no-store")
        response.setHeader("X-Content-Type-Options", "nosniff")
        response.setHeader("Content-Security-Policy", "default-src 'none'")
        response.setHeader("Content-Type", "application/json; charset=utf-8")
        const origin = request.headers.origin
        const remote = request.socket.remoteAddress
        // The protected ingress has already validated this owner request, including its HTTPS origin.
        const verifiedRemote = hasRemotePanelOwnerSession(request)
        const browserIntent = Boolean(origin && (verifiedRemote || origins.has(origin)))
        if (
          (!verifiedRemote && (!hosts.has(request.headers.host ?? "") || (origin && !origins.has(origin)))) ||
          request.headers["sec-fetch-site"] === "cross-site" ||
          (remote !== "127.0.0.1" && remote !== "::ffff:127.0.0.1")
        ) {
          response.statusCode = 403
          response.end(JSON.stringify({ error: "forbidden" }))
          return
        }
        if (!fleet) {
          response.statusCode = 404
          response.end(JSON.stringify({ error: "static-fleet-disabled" }))
          return
        }
        if (await serveNamedPublications(request, response, {
          kind: "site", authorized: true, enabled, intent: "public-static", serialize,
        })) return
        if (await serveRecoverySettings(request, response, {
          kind: "site", intent: "owned-sites", authorized: true, enabled: true,
          settings: (id, change) => change === undefined ? fleet.recoverySettings(id) : serialize(() => fleet.recoverySettings(id, change)),
        })) return
        if (await serveProjectBackups(request, response, {
          kind: "site", authorized: true, enabled: true, intent: "owned-sites", serialize,
          capture: (id, archived) => fleet.backupProject(id, archived),
        })) return
        const route = request.url?.split("?")[0] ?? ""
        try {
          if (publication && route === "/publication" && request.method === "GET") {
            response.end(JSON.stringify({ publication: await publication.status() }))
            return
          }
          const publicRead = /^\/(site-[a-f0-9]{32})\/publication$/.exec(route)
          if (publication && request.method === "GET" && publicRead && request.url === route) {
            response.end(JSON.stringify({ publication: await publication.status(publicRead[1]!), named: await readNamed("site", enabled) }))
            return
          }
          if (publication && request.method === "GET" && route === "/publications" && request.url === route) {
            const publications = (await publication.statuses()).filter(item => item.state !== "stopped").map(item => {
              let siteName: string | null = null
              try {
                if (item.siteId) siteName = fleet.inspect(item.siteId).name
              } catch {
                // An uncertain connector must remain visible even if inventory is unavailable.
              }
              return { ...item, siteName }
            })
            response.end(JSON.stringify({ publications, limit: SITE_LIMIT, named: await readNamed("site", enabled) }))
            return
          }
        } catch {
          response.statusCode = 503
          response.end(JSON.stringify({ error: "publication-state-unavailable" }))
          return
        }
        const publicAction = /^\/(site-[a-f0-9]{32})\/(publish-public|unpublish-public)$/.exec(route)
        if (publication && publicAction && request.method === "POST") {
          if (!browserIntent || request.headers["x-pockethost-intent"] !== "public-static" ||
              request.url !== route || request.headers["transfer-encoding"] !== undefined ||
              ![undefined, "0"].includes(request.headers["content-length"])) {
            response.statusCode = 403
            response.end(JSON.stringify({ error: "publication-not-authorized" }))
            return
          }
          try {
            const siteId = publicAction[1]!
            const state = await serialize(async () => {
              if (publicAction[2] === "unpublish-public") return publication.stop(siteId)
              if (hasNamedPublication(siteId)) throw new ActivePublicationConflict("Named publication is active")
              if (fleet.inspect(siteId).state !== "running" || !(await fleet.health(siteId)))
                throw new Error("Owned site is not ready")
              return publication.start(siteId)
            })
            response.end(JSON.stringify({ publication: state }))
          } catch {
            response.statusCode = 409
            response.end(JSON.stringify({ error: "publication-rejected" }))
          }
          return
        }
        const match = /^\/(site-[a-f0-9]{32})(?:\/(logs|health|files|html|export|start|stop|restart|rollback|deploy|deploy-github|releases|traffic|retirement-revision|archive|restore-archive|delete-archive|project-deletion-review|deletion-review|delete-project))?$/.exec(route)
        const releaseRoute = /^\/(site-[a-f0-9]{32})\/releases\/(r-[a-f0-9]{32})\/(restore|prune)$/.exec(route)
        const id = match?.[1]
        const action = match?.[2]
        if (request.method === "GET" || request.method === "HEAD") {
          try {
            if (id && action === "files" && request.url === route + "?configuration=1") {
              const site = fleet.inspect(id)
              if (!site.activeRelease || site.state === "unknown") throw new Error("No verified release")
              // Do not export or decode ordinary sites with no missing template names.
              const assets = fleet.listActiveFiles(id)
              const names = new Set(assets.map(file => file.name.toLowerCase()))
              const eligible = assets.some(file => /\.(?:ya?ml\.dist|css\.sample)$/i.test(file.name) &&
                !names.has(file.name.replace(/\.(?:dist|sample)$/i, "").toLowerCase()))
              const result = eligible ? fleet.exportActiveZip(id) : null
              if (result && result.release !== site.activeRelease) throw new Error("Site changed during configuration review")
              response.end(JSON.stringify({ release: site.activeRelease, templates: result ? configurationTemplates(decodeSiteZip(result.archive)) : [] }))
              return
            }
            if (id && action === "export") {
              const result = fleet.exportActiveZip(id)
              response.setHeader("Content-Type", "application/zip")
              response.setHeader("Content-Disposition",
                'attachment; filename="' + id + "-" + result.release + '.zip"')
              response.setHeader("Content-Length", result.archive.length)
              response.end(result.archive)
              return
            }
            if (id && action === "traffic") {
              const site = fleet.inspect(id)
              const proof = site.state === "running" && site.pid !== null && site.startTicks !== null
                ? { pid: site.pid, startTicks: site.startTicks } : null
              response.end(JSON.stringify(readOwnedTraffic(id, request.url ?? "", proof)))
              return
            }
            const result = route === "/" ? { sites: fleet.list() } :
              route === "/archived" ? { archives: fleet.listArchived() } :
              id && action === "retirement-revision" ? { revision: fleet.retirementRevision(id) } :
              id && (action === "project-deletion-review" || action === "deletion-review") ? fleet.deletionReview(id, action === "deletion-review") :
              id && !action ? { site: fleet.inspect(id) } :
              id && action === "health" ? { healthy: await fleet.health(id) } :
              id && action === "logs" ? { logs: fleet.logs(id) } :
              id && action === "files" ? { files: fleet.listActiveFiles(id) } :
              id && action === "html" ? fleet.readActiveHtml(id) :
              id && action === "releases" ? { releases: fleet.listReleases(id) } : null
            if (!result) {
              response.statusCode = 404
              response.end("{}")
            } else response.end(JSON.stringify(result))
          } catch {
            response.statusCode = 409
            response.end(JSON.stringify(hostingCatalogReadFailure("site-state-unavailable", route === "/" ? () => fleet.catalogInventory() : undefined)))
          }
          return
        }
        const create = request.method === "POST" && route === "/"
        const importInitial = request.method === "POST" && route === "/import"
        const importGithub = request.method === "POST" && route === "/import-github"
        const updateGithub = request.method === "POST" && Boolean(id) && action === "deploy-github"
        const command = request.method === "POST" && !!id &&
          ["start", "stop", "restart", "rollback"].includes(action ?? "")
        const upload = request.method === "PUT" && !!id && action === "deploy"
        const remove = request.method === "DELETE" && !!id && !action
        const archiveCommand = !!id && ((request.method === "POST" &&
          ["archive", "restore-archive"].includes(action ?? "")) ||
          (request.method === "DELETE" && ["delete-archive", "delete-project"].includes(action ?? "")))
        const versionCommand = !!releaseRoute && (
          (request.method === "POST" && releaseRoute[3] === "restore") ||
          (request.method === "DELETE" && releaseRoute[3] === "prune")
        )
        if (!create && !importInitial && !importGithub && !updateGithub && !command && !upload && !versionCommand && !remove && !archiveCommand) {
          response.statusCode = 404
          response.end("{}")
          return
        }
        if (!browserIntent ||
            request.headers["x-pockethost-intent"] !== "owned-sites") {
          response.statusCode = 403
          response.end(JSON.stringify({ error: "mutation-not-authorized" }))
          return
        }
        if ((command || versionCommand) && (request.headers["transfer-encoding"] !== undefined ||
            ![undefined, "0"].includes(request.headers["content-length"]))) {
          response.statusCode = 403
          response.end(JSON.stringify({ error: "body-not-allowed" }))
          return
        }
        if (importGithub || updateGithub) {
          if (githubImportReading) {
            response.statusCode = 409
            response.end(JSON.stringify({ error: "github-static-import-in-progress" }))
            return
          }
          githubImportReading = true
          try {
            if (request.url !== route || request.headers["content-type"]?.split(";")[0]?.trim() !== "application/json")
              throw new RangeError("GitHub import requires the exact reviewed source body")
            const raw = JSON.parse((await body(request, 2048)).toString("utf8")) as unknown
            const update = updateGithub ? githubStaticUpdateInput(raw) : null
            const input = update ?? githubStaticInstallInput(raw)
            if (update) {
              const site = fleet.inspect(id!)
              if (site.activeRelease !== update.expectedRelease || site.state !== update.expectedState)
                throw new Error("Site changed since GitHub release review")
            }
            request.setTimeout(80000, () => request.destroy())
            // Read and verify source bytes before taking the site mutation queue.
            const result = await acquire(input.repository, input.commit, input.directory, input.digest, files =>
              serialize(() => {
                if (response.destroyed) throw new RangeError("Unconfirmed disconnected import")
                return update
                  ? fleet.deploy(id!, files, { activeRelease: update.expectedRelease, state: update.expectedState })
                  : installInitialStaticRelease(fleet, input.name, files, input.start)
              }))
            reportEvent("owned-release-published")
            response.statusCode = update ? 200 : 201
            response.end(JSON.stringify({ site: result }))
          } catch (error) {
            response.statusCode = error instanceof RangeError || error instanceof SyntaxError ? 400 : 409
            response.end(JSON.stringify({ error: response.statusCode === 400 ? "invalid-static-site-input" : "owned-site-operation-rejected" }))
          } finally {
            githubImportReading = false
          }
          return
        }
        try {
          let archiveApproval: unknown
          if (archiveCommand) {
            if (request.url !== route || request.headers["content-type"]?.split(";")[0]?.trim() !== "application/json")
              throw new RangeError("Archive operation requires exact route and approval")
            archiveApproval = JSON.parse((await body(request, 1024)).toString("utf8"))
          }
          const result = await serialize(async () => {
            if (id && (remove || archiveCommand))
              await requireRetirementUnpublished(id, hasNamedPublication, publication ? key => publication.status(key) : null)
            const current = id && !remove && (action === "stop" || action === "restart")
              ? await publication?.status(id) : null
            if (current?.siteId === id && current && !["stopped", "failed"].includes(current.state) &&
                (action === "stop" || action === "restart"))
              throw new ActivePublicationConflict("Unpublish before stopping or replacing the site process")
            if (create) {
              return fleet.create(await readStaticCreationName(request))
            }
            if (importInitial) {
              // A single owner-approved request: reject invalid archive bytes
              // before allocating a site ID or writing a site directory.
              const query = new URLSearchParams(request.url?.split("?")[1] ?? "")
              const start = query.get("start") === "1"
              if (query.size !== (start ? 2 : 1) || query.getAll("name").length !== 1 ||
                  (start && query.getAll("start").length !== 1))
                throw new RangeError("Invalid new site import parameters")
              const siteName = query.get("name")
              if (!siteName) throw new RangeError("Initial import needs a site name")
              const contentType = request.headers["content-type"]?.split(";")[0]?.trim()
              let files
              if (contentType === "application/zip") {
                files = decodeSiteZip(await body(request, MAX_UPLOAD_BYTES))
              } else if (contentType === "application/json") {
                const data = await body(request, 12 * 1024 * 1024)
                files = decodeSiteFolder(JSON.parse(data.toString("utf8")) as unknown)
              } else throw new RangeError("Initial import requires a static ZIP or folder payload")
              return installInitialStaticRelease(fleet, siteName, files, start)
            }
            if (archiveCommand) {
              if (action === "archive") return fleet.archive(id!, archiveApproval)
              if (action === "restore-archive") return fleet.restoreArchive(id!, archiveApproval)
              if (action === "delete-project") return fleet.deleteProject(id!, archiveApproval)
              return fleet.deleteArchived(id!, archiveApproval)
            }
            if (remove) {
              if (request.headers["content-type"]?.split(";")[0]?.trim() !== "application/json")
                throw new RangeError("Removal requires a site snapshot")
              return fleet.remove(id!, JSON.parse((await body(request, 1024)).toString("utf8")))
            }
            if (upload) {
              const contentType = request.headers["content-type"]?.split(";")[0]?.trim()
              let files
              if (contentType === "application/zip") {
                files = decodeSiteZip(await body(request, MAX_UPLOAD_BYTES))
              } else if (contentType === "application/json") {
                const data = await body(request, 12 * 1024 * 1024)
                const raw: unknown = JSON.parse(data.toString("utf8"))
                if (raw && typeof raw === "object" && "configurationTemplate" in raw) {
                  if (request.url !== route || data.length > 200 * 1024)
                    throw new RangeError("Invalid configuration request")
                  const input = configurationTemplateInput(raw)
                  const site = fleet.inspect(id!)
                  if (site.activeRelease !== input.expectedRelease || site.state !== input.expectedState)
                    throw new Error("Site changed since configuration review")
                  const release = fleet.exportActiveZip(id!)
                  if (release.release !== input.expectedRelease) throw new Error("Configuration source changed")
                  return fleet.deploy(id!, applyConfigurationTemplate(decodeSiteZip(release.archive), input),
                    { activeRelease: input.expectedRelease, state: input.expectedState })
                }
                files = decodeSiteFolder(raw)
              } else throw new RangeError("Only static ZIP or folder upload is accepted")
              return fleet.deploy(id!, files)
            }
            if (versionCommand && releaseRoute) {
              const selectedSite = releaseRoute[1]
              const revision = releaseRoute[2]
              if (!selectedSite || !revision) throw new RangeError("Invalid release route")
              return releaseRoute[3] === "restore"
                ? fleet.restoreRelease(selectedSite, revision)
                : fleet.pruneRelease(selectedSite, revision)
            }
            if (action === "start") return fleet.start(id!)
            if (action === "stop") return fleet.stop(id!)
            if (action === "restart") return fleet.restart(id!)
            return fleet.rollback(id!)
          })
          // These events reflect only successful, explicitly owned site actions.
          if (upload || importInitial) reportEvent("owned-release-published")
          if (action === "rollback" || (versionCommand && releaseRoute?.[3] === "restore"))
            reportEvent("owned-release-rolled-back")
          if (action === "restart") reportEvent("owned-service-restarted")
          response.statusCode = create || importInitial ? 201 : 200
          response.end(JSON.stringify(remove || (archiveCommand && action !== "restore-archive") ? result : { site: result }))
        } catch (error) {
          response.statusCode = error instanceof RangeError || error instanceof SyntaxError ? 400 : 409
          response.end(JSON.stringify({
            error: error instanceof ActivePublicationConflict ? "active-publication" :
              response.statusCode === 400 ? "invalid-static-site-input" : "owned-site-operation-rejected",
          }))
        }
      }
      server.middlewares.use(siteMount, handleSites)
      if (fleet && bindRemoteSites) bindRemoteSites(bindVerifiedPanelOwnerMount(siteMount, handleSites))
    },
  }
}
