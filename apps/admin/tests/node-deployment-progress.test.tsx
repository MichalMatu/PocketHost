import { expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NodeDeploymentProgress, deploymentProgress } from "@/app/projects/views/node-deployment-progress"
import type { SelectedNodeController } from "@/app/projects/state/use-node-project-controller"

const release = "r-" + "a".repeat(32)
const previous = "r-" + "b".repeat(32)
const state = {
  selected: { candidateRelease: release },
  editorDirty: false, busy: false, catalogState: "ready", ownerAuthorized: true,
  executionEnabled: true, canPublish: true,
  plan: { release, allowed: true, reason: "ready-for-explicit-local-deploy" },
  runtime: { activeRelease: previous, state: "running", port: 19300 },
  health: { release: previous, state: "running", ready: true },
} as SelectedNodeController

it("never uses the previous running release or dirty draft as candidate readiness", () => {
  expect(deploymentProgress(state)).toMatchObject({
    source: "Candidate staged", preparation: "Host plan ready",
    deployment: "Ready for explicit deployment", readiness: "Not checked for running candidate",
  })
  expect(deploymentProgress({ ...state, editorDirty: true, canPublish: false })).toMatchObject({
    source: "Unstaged draft", preparation: "Review required", deployment: "Preparation required",
  })
  expect(deploymentProgress({ ...state, busy: true })).toMatchObject({ source: "Not confirmed", deployment: "Not confirmed" })
  const live = { ...state, canPublish: false,
    runtime: { ...state.runtime!, activeRelease: release },
    health: { ...state.health!, release },
  }
  expect(deploymentProgress(live)).toMatchObject({ deployment: "Candidate running", readiness: "HTTP ready" })
  expect(deploymentProgress({ ...live, ownerAuthorized: false })).toMatchObject({ readiness: "Not checked for running candidate" })
})

it("guides the owner to existing workspaces without a new deployment action", async () => {
  const onTab = vi.fn()
  const user = userEvent.setup()
  render(<NodeDeploymentProgress controller={state} onTab={onTab} />)
  expect(screen.getByText("Ready for explicit deployment")).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Open source" }))
  await user.click(screen.getByRole("button", { name: "Open dependencies" }))
  await user.click(screen.getByRole("button", { name: "Open data" }))
  expect(onTab.mock.calls).toEqual([["source"], ["build"], ["data"]])
  expect(screen.queryByRole("button", { name: /deploy|install|publish/i })).toBeNull()
})
