import { describe, expect, it, vi } from "vitest"
import { readCandidateSource, reviewGithubSource } from "@/app/projects/actions/node-source-actions"

import { nodeSourceWriteMatchesReadback, parseCandidates, parseNodeHealth, parseProjectCatalog, requestJson, validProject } from "@/app/projects/node-project-client"

const valid = {
  id: "r-" + "a".repeat(32),
  active: false, candidate: true, previousCandidate: false,
  sourceIntegrity: "verified",
  dependencyPlan: {
    packageName: "owned-node", packageVersion: "1.0.0",
    dependencyCount: 1, status: "review-required",
  },
}

describe("owned Node release inventory", () => {
  it("accepts one verified candidate and refuses repeated identities", () => {
    expect(parseCandidates([valid])).toEqual([valid])
    expect(() => parseCandidates([valid, valid])).toThrow(/inventory/)
  })
  it("rejects malformed release identity and dependency plan", () => {
    expect(() => parseCandidates([{ ...valid, id: "foreign" }])).toThrow(/inventory/)
    expect(() => parseCandidates([{ ...valid, dependencyPlan: null }])).toThrow(/dependency/)
    expect(() => parseCandidates([{ ...valid, dependencyPlan: { ...valid.dependencyPlan, dependencyCount: -1 } }])).toThrow(/inventory/)
    expect(() => parseCandidates([{ ...valid, sourceIntegrity: "unknown" }])).toThrow(/inventory/)
  })
  it("rejects one release claiming both current and previous candidate roles", () => {
    expect(() => parseCandidates([{ ...valid, previousCandidate: true }]))
      .toThrow(/inventory/)
    // Distinct current and previous source versions remain valid.
    const previous = {
      ...valid, id: "r-" + "b".repeat(32), candidate: false, previousCandidate: true,
    }
    expect(parseCandidates([valid, previous])).toEqual([valid, previous])
  })

  it("requires a primitive source-integrity value, not a stringified object", () => {
    expect(() => parseCandidates([{ ...valid, sourceIntegrity: Object("verified") }]))
      .toThrow(/inventory/)
    expect(() => parseCandidates([{
      ...valid, sourceIntegrity: { toString: () => "verified" },
    }])).toThrow(/inventory/)
  })

  it("retains legacy source integrity warnings", () => {
    expect(parseCandidates([{ ...valid, sourceIntegrity: "legacy-needs-restaging" }])[0]
      .sourceIntegrity).toBe("legacy-needs-restaging")
  })
})

describe("owned Node project catalog revisions", () => {
  const created = {
    id: "node-" + "a".repeat(32), name: "Revision fixture",
    kind: "node", state: "created", runtime: "not-provisioned",
    activeRelease: null, candidateRelease: null, previousCandidate: null,
    deploymentCount: 0, createdAt: "2026-11-22T10:00:00Z",
  }

  it("accepts verified zero and positive source revisions", () => {
    expect(validProject(created)).toBe(true)
    expect(validProject({ ...created, deploymentCount: 7 })).toBe(true)
  })

  it.each([undefined, null, -1, 0.5, Number.NaN, Infinity, "0", Number.MAX_SAFE_INTEGER + 1])(
    "rejects an unusable expected source revision %s", revision => {
      expect(validProject({ ...created, deploymentCount: revision })).toBe(false)
    },
  )
})

describe("Node source write acknowledgement readback", () => {
  const original = {
    id: "node-" + "a".repeat(32), name: "Readback fixture",
    kind: "node" as const, state: "source-staged" as const,
    runtime: "not-provisioned" as const, activeRelease: null,
    candidateRelease: "r-" + "b".repeat(32),
    previousCandidate: "r-" + "c".repeat(32),
    deploymentCount: 3, createdAt: "2026-11-22T10:00:00Z",
  }

  it("accepts exact Stage or Restore candidate revision parity", () => {
    expect(nodeSourceWriteMatchesReadback(original.id, original, [original])).toBe(true)
    const restored = {
      ...original, candidateRelease: original.previousCandidate,
      previousCandidate: original.candidateRelease, deploymentCount: 4,
    }
    expect(nodeSourceWriteMatchesReadback(original.id, restored, [restored])).toBe(true)
  })

  it.each([
    { label: "candidate", field: "candidateRelease", value: "r-" + "d".repeat(32) },
    { label: "rollback candidate", field: "previousCandidate", value: null },
    { label: "source revision", field: "deploymentCount", value: 2 },
    { label: "project name", field: "name", value: "Different site" },
    { label: "source stage", field: "state", value: "created" },
  ])("refuses a $label mismatch after acknowledged source write", ({ field, value }) => {
    expect(nodeSourceWriteMatchesReadback(
      original.id, original, [{ ...original, [field]: value }],
    )).toBe(false)
  })

  it("refuses missing, foreign or malformed acknowledgement identities", () => {
    expect(nodeSourceWriteMatchesReadback(original.id, original, [])).toBe(false)
    expect(nodeSourceWriteMatchesReadback("node-" + "d".repeat(32), original, [original])).toBe(false)
    expect(nodeSourceWriteMatchesReadback(original.id, { ...original, deploymentCount: -1 }, [original]))
      .toBe(false)
  })
})

describe("owned Node project catalog integrity", () => {
  const item = {
    id: "node-" + "a".repeat(32), name: "Owned fixture",
    kind: "node", state: "created", runtime: "not-provisioned",
    activeRelease: null, candidateRelease: null, previousCandidate: null,
    deploymentCount: 0, createdAt: "2026-11-22T10:00:00Z",
  }

  it("accepts an empty and a unique owned catalog", () => {
    expect(parseProjectCatalog([])).toEqual([])
    expect(parseProjectCatalog([item])).toEqual([item])
  })

  it("rejects duplicate identities rather than presenting ambiguous project choices", () => {
    expect(() => parseProjectCatalog([item, { ...item, name: "Conflicting label" }]))
      .toThrow("Invalid Node project registry response")
  })

  it("admits 64 unique owned projects and refuses one over the installed limit", () => {
    const atLimit = Array.from({ length: 64 }, (_, index) => ({
      ...item, id: "node-" + index.toString(16).padStart(32, "0"),
    }))
    expect(parseProjectCatalog(atLimit)).toEqual(atLimit)
    const oversized = [...atLimit, { ...item, id: "node-" + "f".repeat(32) }]
    expect(() => parseProjectCatalog(oversized))
      .toThrow("Invalid Node project registry response")
  })
})

describe("owned Node readiness response", () => {
  const release = "r-" + "b".repeat(32)
  it("preserves verified health values without coercion", () => {
    expect(parseNodeHealth({ state: "running", release, ready: true }))
      .toEqual({ state: "running", release, ready: true })
    expect(parseNodeHealth({ state: "stopped", release, ready: null }))
      .toEqual({ state: "stopped", release, ready: null })
    expect(parseNodeHealth({ state: "not-provisioned", release: null, ready: null }))
      .toEqual({ state: "not-provisioned", release: null, ready: null })
  })

  it.each([
    { state: Object("running"), release, ready: true },
    { state: { toString: () => "running" }, release, ready: true },
    { state: 123, release, ready: true },
    { state: "running", release, ready: "true" },
    { state: "running", release, ready: undefined },
    { state: "running", release: undefined, ready: true },
    { state: "created", release, ready: true },
    { state: "not-provisioned", release: null, ready: true },
    { state: "stopped", release, ready: true },
    { state: "unknown", release, ready: true },
    { state: "running", release: null, ready: true },
    { state: "running", release: "foreign", ready: true },
    null,
    [],
  ])("refuses malformed health replies rather than reporting readiness: %s", invalid => {
    expect(() => parseNodeHealth(invalid)).toThrow("Invalid owned Node health response")
  })
})

describe("staged Node source size feedback", () => {
  it.each([
    ["node-source-size-limit", "combined import size limit"],
    ["invalid-node-project-input", "Invalid project input"],
    ["unrecognized-detail", "Invalid project input"],
  ])("separates the typed stage size refusal from other 400 responses (%s)", async (error, message) => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error, message: "do not surface host messages" }), { status: 400 }),
    )
    try {
      await expect(requestJson("/api/node-projects/test/stage", "POST", {})).rejects.toThrow(message)
    } finally {
      fetch.mockRestore()
    }
  })
})

describe("Node verified source byte envelope", () => {
  const id = "node-" + "a".repeat(32)
  const release = "r-" + "b".repeat(32)
  const manifest = { name: "fixture-node", version: "1.0.0", scripts: { start: "node server.mjs" } }
  const lock = { name: "fixture-node", version: "1.0.0", lockfileVersion: 3,
    packages: { "": { name: "fixture-node", version: "1.0.0" } }, description: "x".repeat(340 * 1024) }
  const serverSource = "// " + "x".repeat(70 * 1024) + "\nconsole.log('fixture')"
  const source = { release, manifest: JSON.stringify(manifest), lockfile: JSON.stringify(lock), serverSource,
    extraFiles: { "public/main.js": "// " + "a".repeat(40 * 1024) } }
  it("reopens a larger attested source and refuses a foreign candidate", async () => {
    const getJson = vi.fn(async () => ({ source }))
    await expect(readCandidateSource(getJson, id, release)).resolves.toMatchObject({
      manifest: source.manifest, lockfile: source.lockfile, source: serverSource, extraFiles: source.extraFiles,
    })
    await expect(readCandidateSource(getJson, id, "r-" + "c".repeat(32))).rejects.toThrow(/Invalid verified candidate/)
  })
  it("rejects an aggregate UTF-8 envelope above the stage bound", async () => {
    const huge = { ...source, manifest: JSON.stringify({ ...manifest, description: "ą".repeat(410 * 1024) }) }
    await expect(readCandidateSource(async () => ({ source: huge }), id, release)).rejects.toThrow(/Invalid verified candidate/)
  })
  it("refuses an oversized GitHub preview before changing the editor or staging", async () => {
    const repository = "example/fixture-node"
    const getJson = vi.fn(async () => ({ preview: {
      repository, commit: "a".repeat(40), source: {
        packageJson: { ...manifest, description: "ą".repeat(410 * 1024) },
        packageLock: lock, serverSource, extraFiles: source.extraFiles,
      }, plan: { dependencyCount: 0, commands: { build: null } },
    } }))
    const setManifest = vi.fn(), setLockfile = vi.fn(), setSource = vi.fn(), setGithubReview = vi.fn()
    const controller = { getJson, selected: { id, candidateRelease: null }, githubRepository: repository,
      setManifest, setLockfile, setSource, setGithubReview } as unknown as Parameters<typeof reviewGithubSource>[0]
    await expect(reviewGithubSource(controller)).rejects.toThrow(/source exceeds limit/)
    for (const setter of [setManifest, setLockfile, setSource, setGithubReview]) expect(setter).not.toHaveBeenCalled()
    expect(getJson).toHaveBeenCalledTimes(1)
  })
})
