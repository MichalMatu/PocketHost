import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { ProjectManagementActions } from "../src/app/hosting/project-management-actions"
import { deleteHostingProject, reviewProjectDeletion } from "../src/app/hosting/hosting-lifecycle-client"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it("reuses archive confirmation and requires exact typed name for permanent deletion", async () => {
  const review = { name: "Fixture", bytes: 42, revision: "a".repeat(64) }
  const read = vi.fn(async () => review)
  const archive = vi.fn()
  const remove = vi.fn()
  render(<ProjectManagementActions name="Fixture" archiveTitle="Archive project" scope="one"
    enabled reviewDeletion={read} onArchive={archive} onDelete={remove} />)
  fireEvent.click(screen.getByRole("button", { name: "Archive project" }))
  const cancel = within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" })
  await act(async () => { fireEvent.click(cancel) })
  expect(archive).not.toHaveBeenCalled()
  const deleteAction = screen.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  await waitFor(() => expect(deleteAction.disabled).toBe(false))
  await act(async () => { fireEvent.click(deleteAction) })
  expect(read).toHaveBeenCalledTimes(1)
  const dialog = within(await screen.findByRole("dialog"))
  const button = dialog.getByRole("button", { name: "Delete permanently" }) as HTMLButtonElement
  expect(button.disabled).toBe(true)
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "fixture" } })
  expect(button.disabled).toBe(true)
  fireEvent.change(dialog.getByRole("textbox"), { target: { value: "Fixture" } })
  await act(async () => { fireEvent.click(button); fireEvent.click(button) })
  expect(remove.mock.calls).toEqual([[review]])
  expect(read).toHaveBeenCalledTimes(1)
})

it("cancels a delayed review when project identity changes", async () => {
  let resolve!: (review: { name: string; bytes: number }) => void
  const read = vi.fn(() => new Promise<{ name: string; bytes: number }>(done => { resolve = done }))
  const remove = vi.fn()
  const props = { name: "Fixture", archiveTitle: "Archive project", enabled: true,
    reviewDeletion: read, onArchive: vi.fn(), onDelete: remove }
  const view = render(<ProjectManagementActions {...props} scope="one" />)
  fireEvent.click(screen.getByRole("button", { name: "Delete permanently" }))
  view.rerender(<ProjectManagementActions {...props} scope="two" />)
  await act(async () => { resolve({ name: "Fixture", bytes: 42 }) })
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(remove).not.toHaveBeenCalled()
})

it("binds delete request and receipt to the reviewed project and distinguishes retained outcome", async () => {
  const target = { kind: "node" as const, id: "node-" + "a".repeat(32), name: "Fixture" }
  const review = { ...target, layout: "draft", revision: "a".repeat(64),
    scopes: [{ scope: "project", entries: 1, bytes: 42 }], entries: 1, bytes: 42, state: "reviewed-retained" }
  const fetcher = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => review })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ archived: target.id, state: "archived-review-required" }) })
  vi.stubGlobal("fetch", fetcher)
  const observed = await reviewProjectDeletion(target, "owner")
  expect(await deleteHostingProject(target, observed, "owner")).toBe("archived-review-required")
  expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
    method: "DELETE", headers: { "X-PocketHost-Node-Owner": "owner", "X-PocketHost-Intent": "owned-node-project" },
    body: JSON.stringify({ approved: true, name: "Fixture", expectedRevision: review.revision }),
  })
})
