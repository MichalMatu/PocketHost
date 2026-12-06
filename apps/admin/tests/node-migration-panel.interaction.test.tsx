import { expect, it, vi } from "vitest"
import { act, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NodeMigrationExport, NodeMigrationRecovery } from "@/app/projects/node-migration-panel"
import type { Candidate } from "@/app/projects/node-project-client"

const projectId = "node-" + "a".repeat(32)
const newProjectId = "node-" + "b".repeat(32)
const release = "r-" + "c".repeat(32)
const snapshot = "snapshot-" + "d".repeat(32)
const hash = "e".repeat(64)
const name = "node-migration-01234567-89ab-cdef-0123-456789abcdef-" + hash + ".tar"
const candidate: Candidate = {
  id: release, active: false, candidate: true, previousCandidate: false, sourceIntegrity: "verified",
  dependencyPlan: { packageName: "fixture", packageVersion: "1.0.0", dependencyCount: 0, status: "review-required" },
}
const snapshots = [
  { snapshot, schema: 2 as const, createdAt: "2026-12-05T00:00:00.000Z" },
  { snapshot: "snapshot-" + "f".repeat(32), schema: 1 as const, createdAt: "2026-12-04T00:00:00.000Z" },
]
const action = (fn: () => Promise<void>) => { void fn().catch(() => undefined) }

it("requires explicit verified release and v2 snapshot selection and confirmation", async () => {
  const user = userEvent.setup()
  const onMessage = vi.fn()
  const getJson = vi.fn(async () => ({
    migrationExported: true, projectId, snapshot: hash, name, sha256: hash, bytes: 4096,
  }))
  render(<NodeMigrationExport projectId={projectId} releases={[candidate]} snapshots={snapshots}
    enabled ownerAuthorized busy={false} getJson={getJson} action={action} onMessage={onMessage} />)
  const button = screen.getByRole("button", { name: "Export migration archive" })
  expect((button as HTMLButtonElement).disabled).toBe(true)
  await user.click(screen.getByRole("combobox", { name: "Migration source release" }))
  await user.click(await screen.findByRole("option", { name: /1\.0\.0/ }))
  await user.click(screen.getByRole("combobox", { name: "Migration data snapshot" }))
  expect(screen.getAllByRole("option")).toHaveLength(1)
  await user.click(screen.getByRole("option"))
  await user.click(button)
  const dialog = await screen.findByRole("dialog", { name: "Export project migration archive" })
  expect(getJson).not.toHaveBeenCalled()
  expect(dialog.textContent).toContain(release)
  expect(dialog.textContent).toContain(snapshot)
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
  expect(getJson).not.toHaveBeenCalled()
  await user.click(button)
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Export migration archive" }))
  await waitFor(() => expect(onMessage).toHaveBeenCalledWith(expect.stringContaining("PocketHost-Backups")))
  expect(getJson.mock.calls).toEqual([["/api/v1/node-projects/backup/migration-export", "POST",
    { approved: true, projectId, release, snapshot }]])
})

it("recovers only the selected archive, never starts a project, and drops late replies after unmount", async () => {
  const user = userEvent.setup()
  const message = vi.fn()
  let complete: ((value: Record<string, unknown>) => void) | undefined
  const getJson = vi.fn(async (url: string, method?: "POST") => {
    if (method === "POST") return new Promise<Record<string, unknown>>(resolve => { complete = resolve })
    expect(url).toBe("/api/v1/node-projects/backup/migration")
    return { enabled: true, archives: [{ name, bytes: 4096 }] }
  })
  const props = { keyReady: true, ownerAuthorized: true, busy: false, getJson, action, onMessage: message }
  const view = render(<NodeMigrationRecovery {...props} />)
  expect(getJson).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Inspect migration archives" }))
  await user.click(screen.getByRole("combobox", { name: "Migration archive" }))
  await user.click(await screen.findByRole("option"))
  await user.click(screen.getByRole("button", { name: "Recover to staging" }))
  const dialog = await screen.findByRole("dialog", { name: "Recover project to private staging" })
  expect(dialog.textContent).toContain(name)
  expect(getJson.mock.calls.filter(call => call[1] === "POST")).toHaveLength(0)
  await user.click(within(dialog).getByRole("button", { name: "Recover to staging" }))
  await waitFor(() => expect(complete).toBeDefined())
  expect(getJson.mock.calls.at(-1)).toEqual(["/api/v1/node-projects/backup/migration-restore", "POST", { approved: true, name }])
  view.unmount()
  await act(async () => complete!({
    status: "staged-not-active", runtime: "not-provisioned", consistency: "independently-verified",
    projectId: newProjectId, originalProjectId: projectId, release, stagingId: "recovered-abcdef",
  }))
  expect(message).not.toHaveBeenCalled()
})

it("disables recovery without an available key or owner authorization", async () => {
  const user = userEvent.setup()
  const getJson = vi.fn(async () => ({ enabled: true, archives: [{ name, bytes: 4096 }] }))
  const view = render(<NodeMigrationRecovery keyReady={false} ownerAuthorized busy={false} getJson={getJson} action={action} />)
  await user.click(screen.getByRole("button", { name: "Inspect migration archives" }))
  await screen.findByText("The existing private recovery key is required.")
  expect((screen.getByRole("button", { name: "Recover to staging" }) as HTMLButtonElement).disabled).toBe(true)
  view.rerender(<NodeMigrationRecovery keyReady ownerAuthorized={false} busy={false} getJson={getJson} action={action} />)
  expect((screen.getByRole("button", { name: "Inspect migration archives" }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button", { name: "Recover to staging" }) as HTMLButtonElement).disabled).toBe(true)
})
