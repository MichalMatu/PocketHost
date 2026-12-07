import { useEffect, useState } from "react"
import { readBuildReview, readDependencyReview } from "../actions/node-build-actions"
import type { BuildReview, DependencyReview } from "../node-project-client"
import type { SelectedNodeController } from "./use-node-project-controller"

type Observation = {
  key: string
  identity: string
  dependency: DependencyReview | null
  build: BuildReview | null
}

/** Informational only: never populate controller approval or execution gates. */
export function useNodeBuildObservation(c: SelectedNodeController, direct: boolean, refreshVersion: number) {
  const { selected, ownerAuthorized, editorDirty, busy, getJson, dependencyReview, buildReview } = c
  const identity = direct && ownerAuthorized && !editorDirty && selected.candidateRelease
    ? JSON.stringify([selected.id, selected.candidateRelease, selected.deploymentCount]) : null
  const key = identity ? JSON.stringify([identity, refreshVersion]) : null
  const [observation, setObservation] = useState<Observation | null>(null)
  useEffect(() => {
    if (!key || !identity || busy) return
    let current = true
    const deps = dependencyReview?.release === selected.candidateRelease ? dependencyReview : null
    const build = buildReview?.release === selected.candidateRelease ? buildReview : null
    void Promise.allSettled([
      deps ? Promise.resolve({ review: deps }) : readDependencyReview(getJson, selected),
      build ? Promise.resolve({ review: build }) : readBuildReview(getJson, selected),
    ]).then(([d, b]) => {
      if (current) setObservation({ key, identity,
        dependency: d.status === "fulfilled" ? d.value.review : null,
        build: b.status === "fulfilled" ? b.value.review : null })
    })
    return () => { current = false }
  }, [key, identity, busy, getJson, selected, dependencyReview, buildReview])
  const cached = identity && observation?.identity === identity ? observation : null
  const sample = key && cached?.key === key ? cached : null
  const dependency = key ? (dependencyReview?.release === selected.candidateRelease ? dependencyReview : sample?.dependency ?? null) : null
  const build = key ? (buildReview?.release === selected.candidateRelease ? buildReview : sample?.build ?? null) : null
  const status = (available: boolean, label: string) => !key
    ? (editorDirty ? "Stage the draft to check " + label + "." : "Stage source to check " + label + ".")
    : busy ? "Operation in progress." : available ? "Current candidate: " + label + " checked."
    : sample ? "Could not verify " + label + ". Refresh to retry." : "Checking " + label + "…"
  const dependencyPending = Boolean(key && !sample && !dependency)
  const buildPending = Boolean(key && !sample && !build)
  const displayDependency = dependency ?? (dependencyPending ? cached?.dependency ?? null : null)
  const displayBuild = build ?? (buildPending ? cached?.build ?? null : null)
  return { dependency, build, displayDependency, displayBuild, dependencyPending, buildPending,
    dependencyStatus: dependencyPending && displayDependency ? "Refreshing dependencies; previous result shown." : status(!!dependency, "dependencies"),
    buildStatus: buildPending && displayBuild ? "Refreshing build; previous result shown." : status(!!build, "build") }
}
