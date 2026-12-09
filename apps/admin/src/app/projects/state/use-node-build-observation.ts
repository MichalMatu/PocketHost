import { useEffect, useMemo, useState } from "react"
import { readBuildReview, readDependencyReview } from "../actions/node-build-actions"
import type { BuildReview, DependencyReview } from "../node-project-client"
import type { SelectedNodeController } from "./use-node-project-controller"

type Target = Pick<SelectedNodeController["selected"], "id" | "candidateRelease">
type Reader<T> = (getJson: SelectedNodeController["getJson"], target: Target) => Promise<{ review: T; enabled: boolean }>
type Observation<T> = { key: string; identity: string; review: T | null; enabled: boolean; settled: boolean }

function nextObservation<T>(identity: string | null, key: string | null, busy: boolean,
  supplied: T | null, suppliedEnabled: boolean, previous: Observation<T> | null): Observation<T> | null {
  if (!key || !identity) return null
  if (!busy && supplied) return { key, identity, review: supplied, enabled: suppliedEnabled, settled: true }
  const cached = previous?.identity === identity ? previous : null
  return { key, identity, review: cached ? cached.review : busy ? supplied : null,
    enabled: cached ? cached.enabled : busy && suppliedEnabled, settled: false }
}

function useReview<T extends { release: string }>(
  identity: string | null, key: string | null, busy: boolean,
  getJson: SelectedNodeController["getJson"], id: string, release: string | null,
  read: Reader<T>, supplied: T | null, suppliedEnabled: boolean,
) {
  const inputs = useMemo(() => ({ identity, key, busy, getJson, id, release, read, supplied, suppliedEnabled }),
    [identity, key, busy, getJson, id, release, read, supplied, suppliedEnabled])
  const [state, setState] = useState<{ inputs: typeof inputs; observation: Observation<T> | null }>(() => ({
    inputs, observation: nextObservation(identity, key, busy, supplied, suppliedEnabled, null),
  }))
  let observation = state.observation
  // Invalidate evidence with the input transition, before rendering a stale
  // settled sample. The effect performs only the independent asynchronous read.
  if (state.inputs !== inputs) {
    observation = nextObservation(identity, key, busy, supplied, suppliedEnabled, observation)
    setState({ inputs, observation })
  }
  useEffect(() => {
    if (!key || !identity || busy || supplied) return
    let current = true
    const settle = (review: T | null, enabled: boolean) => {
      if (current) setState(previous => previous.inputs === inputs
        ? { inputs, observation: { key, identity, review, enabled, settled: true } } : previous)
    }
    void read(getJson, { id, candidateRelease: release }).then(({ review, enabled }) => {
      settle(review, enabled)
    }, () => settle(null, false))
    return () => { current = false }
  }, [inputs, identity, key, busy, getJson, id, release, read, supplied])
  const cached = identity && observation?.identity === identity ? observation : null
  const sample = key && cached?.key === key && cached.settled ? cached : null
  const review = key && !busy ? supplied ?? sample?.review ?? null : null
  const pending = Boolean(key && (busy || (!sample && !review)))
  const display = review ?? (pending ? cached?.review ?? supplied : null)
  const enabled = Boolean(review && (supplied ? suppliedEnabled : sample?.enabled))
  const displayEnabled = Boolean(display && (review ? enabled : cached?.review ? cached.enabled : suppliedEnabled))
  return { review, display, pending, enabled, displayEnabled }
}

/** Informational only: never populate controller approval or execution gates. */
export function useNodeBuildObservation(c: SelectedNodeController, direct: boolean, refreshVersion: number) {
  const { selected, ownerAuthorized, editorDirty, busy, getJson, dependencyReview, buildReview } = c
  const release = selected.candidateRelease
  const identity = direct && ownerAuthorized && !editorDirty && release
    ? JSON.stringify([selected.id, release, selected.deploymentCount]) : null
  const key = identity ? JSON.stringify([identity, refreshVersion]) : null
  const d = useReview<DependencyReview>(identity, key, busy, getJson, selected.id, release, readDependencyReview,
    dependencyReview?.release === release ? dependencyReview : null, c.dependencyInstallEnabled)
  const b = useReview<BuildReview>(identity, key, busy, getJson, selected.id, release, readBuildReview,
    buildReview?.release === release ? buildReview : null, c.buildEnabled)
  const status = (part: typeof d | typeof b, label: string) => !key
    ? (!ownerAuthorized ? "Owner access is required." : editorDirty ? "Stage the draft to check " + label + "." : "Stage source to check " + label + ".")
    : busy ? "Operation in progress." : part.review ? "Current candidate: " + label + " checked."
    : part.pending ? part.display ? "Refreshing " + label + "; previous result shown." : "Checking " + label + "…"
    : "Could not verify " + label + ". Refresh to retry."
  return { dependency: d.review, build: b.review, displayDependency: d.display, displayBuild: b.display,
    dependencyPending: d.pending, buildPending: b.pending, dependencyEnabled: d.enabled, buildEnabled: b.enabled,
    displayDependencyEnabled: d.displayEnabled, displayBuildEnabled: b.displayEnabled,
    dependencyStatus: status(d, "dependencies"), buildStatus: status(b, "build") }
}
