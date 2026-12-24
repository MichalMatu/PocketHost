import * as React from "react"
import { MemoryRouter } from "react-router-dom"
import { act, cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import TermuxCenterPage from "@/app/termux/page"
import BackupsPage from "@/app/termux/backups-page"

const boundary = vi.hoisted(() => ({
  entry: "remote" as "remote" | "local",
  useNodeController: vi.fn(() => ({ busy: false, catalogReading: false })),
}))

vi.mock("@/app/security/panel-auth-client", () => ({
  usePanelAuth: () => ({ status: { entry: boundary.entry } }),
}))
vi.mock("@/components/layouts/standard-page-layout", () => ({
  StandardPageLayout: ({ children, title }: { children: React.ReactNode; title: string }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}))
vi.mock("@/app/projects/state/use-node-project-controller", () => ({
  useNodeProjectController: boundary.useNodeController,
}))
vi.mock("@/app/termux/full-files", () => ({
  TermuxFileExplorer: () => <div>File explorer fixture</div>,
}))
vi.mock("@/app/local-agent/ssh-connections-panel", () => ({
  SSHConnectionsPanel: () => <div>Terminal controls fixture</div>,
}))
vi.mock("@/app/hosting/archived-projects", () => ({
  ArchivedProjects: () => <div>Archived projects fixture</div>,
}))
vi.mock("@/app/hosting/project-backups-panel", () => ({
  ProjectBackupsPanel: () => <div>Project backup controls fixture</div>,
}))
vi.mock("@/app/termux/system-backups", () => ({
  FullTermuxBackups: () => <div>System backup controls fixture</div>,
}))
vi.mock("@/app/termux/admin-actions", () => ({
  PackageManager: () => <div>Package controls fixture</div>,
  WorkspaceBackupActions: () => null,
  ResticActions: () => null,
}))
vi.mock("@/app/termux/capability-catalog", () => ({ CapabilityCatalog: () => null }))
vi.mock("@/app/projects/views/node-backups-view", () => ({ NodeBackupsView: () => null }))
vi.mock("@/app/projects/views/node-access-view", () => ({ NodeAccessView: () => null }))
vi.mock("@/app/projects/views/node-feedback", () => ({ NodeFeedback: () => null }))

const fetchFixture = vi.fn()
const rawFiles = "Browse raw device files on the local panel."
const rawTerminal = "Open the raw terminal on the local panel."

async function mount(path: string, page: React.ReactElement) {
  render(<MemoryRouter initialEntries={[path]}>{page}</MemoryRouter>)
  await act(async () => {})
}

describe("Termux entry presentation", () => {
  beforeEach(() => {
    boundary.entry = "remote"
    boundary.useNodeController.mockClear()
    fetchFixture.mockClear()
    vi.stubGlobal("fetch", fetchFixture)
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it.each(["local", "remote"] as const)("uses the native Packages screen and reads the same data on %s", async entry => {
    boundary.entry = entry
    await mount("/packages", <TermuxCenterPage section="packages" />)
    const nav = within(screen.getByRole("navigation", { name: "Termux sections" }))
    expect(nav.getAllByRole("link", { name: "Terminal" })).toHaveLength(1)
    expect(nav.getByRole("link", { name: "Platform" }).getAttribute("href")).toBe("/settings/platform")
    expect(screen.getByRole("heading", { name: "Packages & Software" })).toBeTruthy()
    expect(screen.getByText("Package controls fixture")).toBeTruthy()
    expect(fetchFixture.mock.calls.map(([url]) => url)).toEqual([
      "/api/v1/observability", "/api/v1/termux-admin?mode=capability-catalog",
    ])
  })

  it.each([
    ["/files", "files", "File Manager", "File explorer fixture", rawFiles],
    ["/terminal", "terminal", "Terminal", "Terminal controls fixture", rawTerminal],
  ] as const)("keeps %s in the shared navigation without enabling raw device access", async (path, section, title, controls, notice) => {
    await mount(path, <TermuxCenterPage section={section} />)
    expect(screen.getByRole("navigation", { name: "Termux sections" })).toBeTruthy()
    expect(screen.getByRole("heading", { name: title })).toBeTruthy()
    expect(screen.getByText(notice)).toBeTruthy()
    expect(screen.queryByText(controls)).toBeNull()
  })

  it.each([
    ["/archives", "Archives", "Archived projects fixture"],
    ["/project-backups", "Project backups", "Project backup controls fixture"],
    ["/backups", "System backups", "System backup controls fixture"],
  ] as const)("opens the native %s workspace directly on remote entry", async (path, title, controls) => {
    await mount(path, <BackupsPage />)
    expect(screen.getByRole("heading", { name: title })).toBeTruthy()
    expect(screen.getByText(controls)).toBeTruthy()
    if (path === "/project-backups") expect(boundary.useNodeController).toHaveBeenCalledWith(null)
  })

  it("preserves the local Files workspace", async () => {
    boundary.entry = "local"
    await mount("/files", <TermuxCenterPage section="files" />)
    expect(screen.getByText("File explorer fixture")).toBeTruthy()
    expect(screen.queryByText(rawFiles)).toBeNull()
  })

  it("preserves the local Project backups controller and controls", async () => {
    boundary.entry = "local"
    await mount("/project-backups", <BackupsPage />)
    expect(screen.getByText("Project backup controls fixture")).toBeTruthy()
    expect(boundary.useNodeController).toHaveBeenCalledWith(null)
    expect(screen.queryByText(rawFiles)).toBeNull()
  })
})
