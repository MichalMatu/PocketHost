import { expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"
import { NodeDeploymentProgress } from "@/app/projects/views/node-deployment-progress"
import { deploymentProgress } from "@/app/projects/views/node-deployment-state"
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

it("shows only the actionable preparation state without duplicate navigation", () => {
  const { rerender } = render(<NodeDeploymentProgress controller={state} />)
  const status = screen.getByLabelText("Deployment progress")
  expect(status.textContent).toBe("Candidate ready to deploy.")
  expect(screen.queryByRole("button")).toBeNull()
  expect(within(status).queryByRole("link")).toBeNull()
  rerender(<NodeDeploymentProgress controller={{ ...state, editorDirty: true, canPublish: false }} />)
  expect(status.textContent).toBe("Validate and stage the draft in Source.")
  rerender(<NodeDeploymentProgress controller={{ ...state, busy: true }} displayProgress={deploymentProgress(state)} />)
  expect(status.getAttribute("aria-busy")).toBe("true")
  expect(status.textContent).toBe("Candidate ready to deploy.")
  rerender(<NodeDeploymentProgress controller={{ ...state, runtime: null, plan: null, canPublish: false, ownerAuthorized: false }} />)
  expect(status.textContent).toBe("Deployment state unconfirmed. Refresh before acting.")
})
