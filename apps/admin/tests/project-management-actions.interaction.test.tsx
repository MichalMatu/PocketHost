import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ProjectManagementActions } from "../src/app/hosting/project-management-actions"
import { deleteHostingProject, reviewProjectDeletion } from "../src/app/hosting/hosting-lifecycle-client"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("offers only reversible archiving and confirms exactly once", async () => {
  const revision = "a".repeat(64)
  const read = vi.fn(async () => revision)
  const archive = vi.fn()
  render(<ProjectManagementActions name="Fixture" archiveTitle="Archive project" scope="one"
    enabled reviewArchive={read} onArchive={archive} />)
  expect(screen.queryByRole("button", { name: "Delete permanently" })).toBeNull()
  expect(screen.getByRole("link", { name: "Archives" }).getAttribute("href")).toBe("/archives")
  expect(screen.getByRole("link", { name: "Archives" }).classList.contains("min-h-10")).toBe(true)
  const action = screen.getByRole("button", { name: "Archive project" }) as HTMLButtonElement
  fireEvent.click(action)
  const cancel = within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" })
  await act(async () => { fireEvent.click(cancel) })
  expect(archive).not.toHaveBeenCalled()
  await waitFor(() => expect(action.disabled).toBe(false))
  fireEvent.click(action)
  const confirm = within(await screen.findByRole("dialog")).getByRole("button", { name: "Archive" })
  await act(async () => { fireEvent.click(confirm); fireEvent.click(confirm) })
  expect(archive.mock.calls).toEqual([[revision]])
  expect(read).toHaveBeenCalledTimes(2)
})

it("cancels a delayed archive review when project identity changes", async () => {
  let resolve!: (revision: string) => void
  const read = vi.fn(() => new Promise<string>(done => { resolve = done }))
  const archive = vi.fn()
  const props = { name: "Fixture", archiveTitle: "Archive project", enabled: true,
    reviewArchive: read, onArchive: archive }
  const view = render(<ProjectManagementActions {...props} scope="one" />)
  fireEvent.click(screen.getByRole("button", { name: "Archive project" }))
  view.rerender(<ProjectManagementActions {...props} scope="two" />)
  await act(async () => { resolve("a".repeat(64)) })
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(archive).not.toHaveBeenCalled()
})

it("binds permanent deletion only to an exact retained archive and receipt", async () => {
  const target = { kind: "node" as const, id: "node-" + "a".repeat(32), name: "Fixture" }
  const review = { ...target, layout: "draft", revision: "a".repeat(64),
    scopes: [{ scope: "archive", entries: 1, bytes: 42 }], entries: 1, bytes: 42, state: "reviewed-retained" }
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => review })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ deleted: target.id, revision: review.revision }) })
  vi.stubGlobal("fetch", fetcher)
  const observed = await reviewProjectDeletion(target, "owner")
  await deleteHostingProject(target, observed, "owner")
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/node-projects/" + target.id + "/deletion-review",
    "/api/v1/node-projects/" + target.id + "/delete-archive",
  ])
  expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
    method: "DELETE", headers: { "X-PocketHost-Node-Owner": "owner", "X-PocketHost-Intent": "owned-node-project" },
    body: JSON.stringify({ approved: true, name: "Fixture", expectedRevision: review.revision }),
  })
})
