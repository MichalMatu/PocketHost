import { render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ProjectBackupsPanel } from "@/app/hosting/project-backups-panel"

afterEach(() => vi.unstubAllGlobals())

it.each([
  ["static", "site"], ["node", "node"], ["python", "python"],
] as const)("explains a blocked %s backup without attempting a write", async (kind, prefix) => {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    expect(options?.method).not.toBe("POST")
    return { ok: true, json: async () => ({ enabled: true, snapshots: [] }) }
  })
  vi.stubGlobal("fetch", fetcher)
  const target = { kind, id: prefix + "-" + "a".repeat(32), captureAllowed: false }
  const view = render(<ProjectBackupsPanel target={target} refreshVersion={0} />)
  const hint = "Stop the project before creating a backup. If its status is unknown, refresh first."
  await screen.findByText(hint)
  expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(true)
  view.rerender(<ProjectBackupsPanel target={{ ...target, captureAllowed: true }} refreshVersion={0} />)
  await waitFor(() => expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(false))
  expect(screen.queryByText(hint)).toBeNull()
})

it("distinguishes unavailable backup storage from a project that needs to stop", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true, json: async () => ({ enabled: false, snapshots: [] }),
  })))
  render(<ProjectBackupsPanel target={{ kind: "node", id: "node-" + "a".repeat(32), captureAllowed: false }} refreshVersion={0} />)
  await screen.findByText("Backup storage is unavailable on this device.")
  expect(screen.queryByText(/Stop the project before creating a backup/)).toBeNull()
  expect((screen.getByRole("button", { name: "Create backup" }) as HTMLButtonElement).disabled).toBe(true)
})
