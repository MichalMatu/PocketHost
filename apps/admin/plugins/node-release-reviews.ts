import { describeNodeDependencies } from "../../../src/shared/node-dependency-plan.ts"
import type { NodeProjectHost } from "../../../src/modules/host/node-project-host.ts"
import type { NodeRunitHost } from "../../../src/modules/host/node-runit-host.ts"
import type { NodeDependencyPreparer } from "../../../src/modules/host/node-dependency-preparer.ts"
import type { NodeBuildPreparer } from "../../../src/modules/host/node-build-preparer.ts"

export function nodeReleaseReviews(
  host: NodeProjectHost | null,
  runtime: NodeRunitHost | null,
  preparer: NodeDependencyPreparer | null,
  builder: NodeBuildPreparer | null,
  releaseInUse: (projectId: string, releaseId: string) => boolean,
) {
  const dependencyReview = (id: string) => {
    const review = runtime!.reviewDependencySetup(id)
    const candidate = host!.release(id, review.release)
    if (candidate.project.candidateRelease !== review.release) throw new Error("Candidate changed")
    const rows = describeNodeDependencies(JSON.parse(candidate.source.manifest), JSON.parse(candidate.source.lock))
    if (rows.length !== review.dependencyCount || rows.length > 500) throw new Error("Invalid inventory")
    return { ...review, rows }
  }
  const buildReview = (projectId: string) => {
    const review = runtime!.reviewDependencySetup(projectId)
    const { plan } = host!.release(projectId, review.release)
    const buildRequired = plan.commands.build !== null
    let dependenciesPrepared = plan.dependencyCount === 0
    if (!dependenciesPrepared) {
      try { preparer!.verifyPrepared(projectId, review.release); dependenciesPrepared = true }
      catch { /* A missing or changed tree never receives approval. */ }
    }
    let artifactVerified = false
    let artifact: { entries: number; bytes: number; files: string[]; truncated: boolean } | null = null
    if (buildRequired) {
      try {
        const result = builder!.inspectBuilt(projectId, review.release)
        artifact = {
          entries: result.entries, bytes: result.bytes,
          files: result.files, truncated: result.truncated,
        }
        artifactVerified = true
      } catch { /* No verified output yet. */ }
    }
    const blockers = [...review.blockers]
    if (releaseInUse(projectId, review.release)) blockers.push("release-in-use")
    const status = !buildRequired ? "not-required" :
      blockers.length ? "blocked" :
      artifactVerified ? "verified" :
      dependenciesPrepared ? "ready-to-build" : "requires-dependencies"
    return {
      release: review.release, status, buildRequired,
      script: buildRequired ? builder!.buildScript(projectId, review.release) : null,
      dependencyCount: plan.dependencyCount, dependenciesPrepared,
      artifactVerified, artifact, blockers,
    }
  }
  return { dependencyReview, buildReview }
}
