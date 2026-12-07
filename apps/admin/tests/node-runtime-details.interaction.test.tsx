import * as React from "react"
import { expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"
import { NodeRuntimeDetails, NodeDependencyInventory } from "@/app/projects/node-runtime-details"
import { validDependencyRows } from "@/app/projects/node-project-client"
import type { RuntimeState, RuntimePlan, BuildReview, DependencyReview } from "@/app/projects/node-project-client"

it("keeps runtime details visible with unchanged missing-data copy", () => {
  const view = render(<NodeRuntimeDetails runtime={null} plan={null}
    buildReview={null} dependencyReview={null} />)
  expect(view.container.querySelector('section[data-testid="node-runtime-details"]')).not.toBeNull()
  expect(view.container.querySelector("details, summary")).toBeNull()
  expect(screen.getByText("Technical details")).toBeTruthy()
  expect(screen.getByLabelText("Node local address").textContent).toContain("not assigned")
  expect(screen.getByText(/Staged candidate plan:/).textContent).toContain("not checked")
  expect(screen.getByText(/Health policy \(read-only\):/).textContent)
    .toContain("No automatic restart is authorized.")
  expect(screen.queryByLabelText("Node build setup")).toBeNull()
  expect(screen.queryByLabelText("Node dependency setup")).toBeNull()
})

it("renders verified runtime, dependency and build readbacks without initiating actions", () => {
  const release = "r-" + "a".repeat(32)
  const runtime: RuntimeState = {
    state: "running", port: 19090, desired: "running", activeRelease: release,
    lastGoodRelease: release, previousGoodRelease: null, history: [],
    healthDecision: { action: "none", reason: "healthy", nextEligibleAtMs: null },
  }
  const plan: RuntimePlan = {
    release, port: 19090, missingTools: [], nodeVersion: "22", npmVersion: "10",
    conflicts: [], dependencyCount: 2, allowed: true, reason: "reviewed",
  }
  const buildReview: BuildReview = {
    release, status: "verified", buildRequired: true, script: "npm run build",
    dependencyCount: 2, dependenciesPrepared: true, artifactVerified: true,
    artifact: { entries: 1, bytes: 240, files: ["dist/server.js"], truncated: false },
    blockers: [],
  }
  const dependencyReview: DependencyReview = {
    release, status: "prepared", dependencyCount: 2, installRequired: true,
    buildRequired: true, installCommand: ["npm", "ci"],
    buildCommand: ["npm", "run", "build"], blockers: [], executed: false,
  }
  const view = render(<NodeRuntimeDetails runtime={runtime} plan={plan}
    buildReview={buildReview} dependencyReview={dependencyReview} />)
  expect(view.container.querySelector("details, summary")).toBeNull()
  expect(screen.getByLabelText("Node local address").textContent)
    .toContain("http://127.0.0.1:19090/")
  expect(screen.getByLabelText("Node build setup").textContent)
    .toContain("dist/server.js")
  expect(screen.getByLabelText("Node dependency setup").textContent)
    .toContain("Installed package bytes verified")
  expect(screen.getByText(/Health policy \(read-only\):/).textContent).toContain("healthy")
  expect(view.container.querySelector("button")).toBeNull()
})

it("shows only declared and locked candidate versions, including absent lock entries", () => {
  const rows = [
    { name: "express", kind: "production" as const, declared: "^5.0.0", locked: "5.1.0" },
    { name: "@scope/tool", kind: "development" as const, declared: "^2.0.0", locked: null },
  ]
  expect(validDependencyRows(rows, 2)).toBe(true)
  expect(validDependencyRows([rows[0], rows[0]], 2)).toBe(false)
  expect(validDependencyRows(rows, 1)).toBe(false)
  expect(validDependencyRows([{ ...rows[0], locked: 123 }], 1)).toBe(false)
  expect(validDependencyRows(undefined, 2)).toBe(true)
  const review: DependencyReview = {
    release: "r-" + "a".repeat(32), status: "blocked", dependencyCount: 2,
    installRequired: true, buildRequired: false, installCommand: ["npm", "ci"],
    buildCommand: null, blockers: ["missing-lock:@scope/tool"], executed: false, rows,
  }
  const view = render(<NodeDependencyInventory dependencyReview={review} />)
  expect(view.container.querySelector("details, summary")).toBeNull()
  const express = screen.getByRole("rowheader", { name: "express" }).closest("tr")!
  expect(within(express).getByRole("cell", { name: "^5.0.0" })).toBeTruthy()
  expect(within(express).getByRole("cell", { name: "5.1.0" })).toBeTruthy()
  const tool = screen.getByRole("rowheader", { name: "@scope/tool" }).closest("tr")!
  expect(within(tool).getByRole("cell", { name: "^2.0.0" })).toBeTruthy()
  expect(within(tool).getByRole("cell", { name: "not recorded" })).toBeTruthy()
  view.rerender(<NodeDependencyInventory dependencyReview={{ ...review, rows: undefined }} />)
  expect(screen.getByText("Dependency inventory unavailable.")).toBeTruthy()
})
