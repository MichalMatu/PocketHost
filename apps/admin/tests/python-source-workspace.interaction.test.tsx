import * as React from "react"
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import { PythonWorkspace } from "@/app/projects/python/python-workspace"
import type { PythonProject } from "@/app/projects/python/python-project-client"

vi.mock("@/app/projects/python/python-source-review", () => ({
  PythonSourceReview: () => React.createElement("div", { "data-testid": "source-review" }),
}))
vi.mock("@/app/projects/python/python-deployment-panel", () => ({ PythonDeploymentPanel: () => null }))
vi.mock("@/app/projects/python/python-backup-panel", () => ({ PythonBackupPanel: () => null }))
vi.mock("@/app/hosting/project-backups-panel", () => ({ ProjectBackupsPanel: () => null }))
vi.mock("@/app/hosting/hosting-recovery-panel", () => ({ HostingRecoveryPanel: () => null }))
vi.mock("@/app/sites/static-public-access-panel", () => ({ StaticPublicAccessPanel: () => null }))
vi.mock("@/app/projects/python/python-archive-panel", () => ({ PythonArchivePanel: () => null }))
vi.mock("@/app/projects/python/python-runtime-actions", () => ({ PythonRuntimeActions: () => null }))
vi.mock("@/app/projects/python/python-unit-logs", () => ({ PythonUnitLogs: () => null }))
vi.mock("@/components/traffic-panel", () => ({ TrafficPanel: () => null }))
vi.mock("@/app/sites/site-card-details", () => ({ SiteProcessSummary: () => null }))

afterEach(cleanup)

const draft: PythonProject = {
  schema: 1,
  id: "python-" + "e".repeat(32),
  name: "Python draft fixture",
  kind: "python",
  createdAt: "2026-12-10T00:00:00Z",
  state: "not-provisioned",
  port: null,
  activeRelease: null,
  candidateRelease: null,
  lastGoodRelease: null,
  previousGoodRelease: null,
  metrics: null,
}

function renderSource(entry: "remote" | "local") {
  const status = entry === "remote"
    ? { state: "configured", authenticated: true, username: "fixture", localControl: false, entry: "remote", loginRequired: true } as const
    : { state: "configured", authenticated: true, username: "fixture", localControl: true } as const
  const noop = () => {}
  return render(
    <PanelAuthContext.Provider value={{ status, refresh: async () => status }}>
      <PythonWorkspace project={draft} token="" selection={null} tab="source" enabled busy={false}
        refreshVersion={0} onTab={noop} onArchived={noop} onBusy={noop} onChanged={noop} />
    </PanelAuthContext.Provider>,
  )
}

it("shows the LAN-only message without mounting Source review on protected entry", () => {
  renderSource("remote")
  expect(screen.getByText("Available only on the local network.").getAttribute("role")).toBe("status")
  expect(screen.queryByTestId("source-review")).toBeNull()
})

it("keeps the existing Source review mounted on the local network", () => {
  renderSource("local")
  expect(screen.getByTestId("source-review")).toBeTruthy()
  expect(screen.queryByText("Available only on the local network.")).toBeNull()
})
