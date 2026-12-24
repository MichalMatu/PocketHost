import { afterEach, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"

afterEach(() => vi.unstubAllGlobals())

it.each(["partial", "committed", "not committed"] as const)("reconciles an unconfirmed move: %s", async outcome => {
  const file = { name: "note.txt", kind: "file", bytes: 3 }
  const moved = { ...file, name: "moved.txt" }
  const reads: string[] = []
  const posts: string[] = []
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      const body = JSON.parse(String(options.body))
      posts.push(body.name)
      if (posts.length === 1) throw new TypeError("Reply lost")
      return { ok: true, json: async () => ({ changed: true }) }
    }
    const params = new URL(url, "http://localhost").searchParams
    if (params.get("mode") === "file-roots")
      return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
    const path = params.get("path") ?? ""
    const shared = params.get("root") === "shared"
    if (posts.length && !shared) reads.push(path)
    const entries = shared ? [] : path === "dest"
      ? (outcome === "committed" ? [moved] : [])
      : (posts.length && outcome === "committed" ? [] : [file])
    return { ok: true, json: async () => ({ path, entries, truncated: path === "dest" && outcome === "partial" }) }
  }))
  const user = userEvent.setup()
  render(<TermuxFileExplorer />)
  await user.click(await screen.findByRole("button", { name: "Actions for note.txt" }))
  await user.click(await screen.findByRole("menuitem", { name: "Move to…" }))
  await user.type(screen.getByRole("textbox", { name: "Termux destination" }), "dest/moved.txt")
  await user.click(screen.getByRole("button", { name: "Move", exact: true }))
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Move", exact: true }))
  const alert = await screen.findByRole("alert")
  expect(reads).toEqual(["", "dest"])
  expect(posts).toEqual(["move"])

  if (outcome === "not committed") {
    expect(alert.textContent).toContain("destination is free")
    await user.click(screen.getByRole("button", { name: "Move", exact: true }))
    expect(posts).toEqual(["move"])
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Move", exact: true }))
    await screen.findByText("move completed")
    expect(posts).toEqual(["move", "move"])
  } else {
    expect(alert.textContent).toContain(outcome === "partial" ? "Could not verify both folders" : "destination name exists")
    expect(screen.queryByRole("button", { name: "Move", exact: true })).toBeNull()
    await user.click(screen.getByRole("button", { name: "Check move status" }))
    await screen.findByRole("alert")
    expect(reads).toEqual(["", "dest", "", "dest"])
    expect(posts).toEqual(["move"])
  }
})
