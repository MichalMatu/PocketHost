import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { deleteRelease, useReleasePrune, verifyPrunedInventory } from "@/app/hosting/release-prune"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const id = "python-" + "a".repeat(32)
const release = "r-" + "b".repeat(32)
const revision = "c".repeat(64)

function Review({ scope, onPrune }: { scope: string; onPrune: (id: string, revision: string) => void }) {
  const prune = useReleasePrune(id, "", scope, true, onPrune)
  return <>
    <button disabled={prune.reading} onClick={() => void prune.review(release)}>Review</button>
    {prune.dialog}
  </>
}

it("reviews first, cancels changed scope and requires explicit confirmation", async () => {
  const fetcher = vi.fn(async () => ({
    ok: true, json: async () => ({ release, revision, entries: 3, bytes: 42 }),
  }))
  vi.stubGlobal("fetch", fetcher)
  const onPrune = vi.fn()
  const { rerender } = render(<Review scope="one" onPrune={onPrune} />)
  fireEvent.click(screen.getByRole("button", { name: "Review" }))
  await screen.findByRole("dialog")
  expect(screen.getByText(/42 B of file data/)).toBeTruthy()
  expect(onPrune).not.toHaveBeenCalled()
  rerender(<Review scope="two" onPrune={onPrune} />)
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(onPrune).not.toHaveBeenCalled()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it("sends exact revision on explicit confirmation and verifies the removed identity", async () => {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => ({
    ok: true, json: async () => options?.method === "DELETE" ? { deleted: release, revision } : { release, revision, entries: 3, bytes: 42 },
  }))
  vi.stubGlobal("fetch", fetcher)
  const onPrune = vi.fn()
  render(<Review scope="one" onPrune={onPrune} />)
  fireEvent.click(screen.getByRole("button", { name: "Review" }))
  fireEvent.click(await screen.findByRole("button", { name: "Delete release" }))
  await vi.waitFor(() => expect(onPrune).toHaveBeenCalledWith(release, revision))
  await deleteRelease(id, release, "", revision)
  expect(fetcher.mock.calls[1]?.[1]).toMatchObject({
    method: "DELETE", body: JSON.stringify({ approved: true, expectedRevision: revision }),
    headers: { "X-PocketHost-Intent": "owned-python-project" },
  })
  const other = "r-" + "d".repeat(32)
  expect(() => verifyPrunedInventory([release, other], [other], release)).not.toThrow()
  expect(() => verifyPrunedInventory([release, other], [], release)).toThrow()
})
