import { useEffect, useState } from "react"
import { readBuildReview, readDependencyReview } from "../actions/node-build-actions"
import type { BuildReview, DependencyReview } from "../node-project-client"
import type { SelectedNodeController } from "./use-node-project-controller"

type Observation = {
  key: string
  dependency: DependencyReview | null
  build: BuildReview | null
}

/** Informational only: never populate controller approval or execution gates. */
export function useNodeBuildObservation(c: SelectedNodeController, direct: boolean, refreshVersion: number) {
  const { selected, ownerAuthorized, editorDirty, busy, getJson, dependencyReview, buildReview } = c
  const key = direct && ownerAuthorized && !editorDirty && selected.candidateRelease
    ? JSON.stringify([selected.id, selected.candidateRelease, selected.deploymentCount, refreshVersion]) : null
  const [observation, setObservation] = useState<Observation | null>(null)
  useEffect(() => {
    if (!key || busy) return
    let current = true
    const deps = dependencyReview?.release === selected.candidateRelease ? dependencyReview : null
    const build = buildReview?.release === selected.candidateRelease ? buildReview : null
    void Promise.allSettled([
      deps ? Promise.resolve({ review: deps }) : readDependencyReview(getJson, selected),
      build ? Promise.resolve({ review: build }) : readBuildReview(getJson, selected),
    ]).then(([d, b]) => {
      if (current) setObservation({ key,
        dependency: d.status === "fulfilled" ? d.value.review : null,
        build: b.status === "fulfilled" ? b.value.review : null })
    })
    return () => { current = false }
  }, [key, busy, getJson, selected, dependencyReview, buildReview])
  const sample = key && observation?.key === key ? observation : null
  const dependency = key ? (dependencyReview?.release === selected.candidateRelease ? dependencyReview : sample?.dependency ?? null) : null
  const build = key ? (buildReview?.release === selected.candidateRelease ? buildReview : sample?.build ?? null) : null
  const status = (available: boolean, label: string) => !key
    ? (editorDirty ? "Stage the draft to check " + label + "." : "Stage source to check " + label + ".")
    : busy ? "Operation in progress." : available ? "Current candidate: " + label + " checked."
    : sample ? "Could not verify " + label + ". Refresh to retry." : "Checking " + label + "…"
  return { dependency, build, dependencyStatus: status(!!dependency, "dependencies"), buildStatus: status(!!build, "build") }
}
