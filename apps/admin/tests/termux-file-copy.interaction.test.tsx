import { afterEach, expect, it, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"

afterEach(() => vi.unstubAllGlobals())

it("retains unresolved selected copies and never replays an acknowledged copy", async () => {
  const user = userEvent.setup()
  const files = ["a.txt", "b.txt", "c.txt"].map(name => ({ name, kind: "file", bytes: 5 }))
  const target: typeof files = []
  const posts = vi.fn()
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      const payload = JSON.parse(String(options.body))
      posts(payload)
      const entry = files.find(item => item.name === payload.path)!
      target.push(entry)
      if (entry.name === "b.txt") throw new Error("Response lost")
      return new Response(JSON.stringify({ changed: true }))
    }
    if (url.includes("mode=file-roots"))
      return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
    const path = new URL(url, "http://localhost").searchParams.get("path") ?? ""
    return { ok: true, json: async () => ({ path, entries: path === "dest" ? target : files, truncated: false }) }
  }))
  render(<TermuxFileExplorer />)
  const selection = (name: string) => screen.getByRole("button", { name: "Select " + name + " for copy or ZIP" })
  await screen.findByRole("button", { name: "Select a.txt for copy or ZIP" })
  for (const { name } of files) await user.click(selection(name))
  await user.type(screen.getByRole("textbox", { name: "Copy destination directory" }), "dest")
  const confirmCopy = async () => {
    await user.click(screen.getByRole("button", { name: "Copy selected files" }))
    await user.click(within(await screen.findByRole("dialog", { name: "Copy selected files" }))
      .getByRole("button", { name: "Copy files" }))
  }
  await confirmCopy()
  expect((await screen.findByRole("alert")).textContent).toContain("Copy result unconfirmed: b.txt")
  expect(selection("a.txt").getAttribute("aria-pressed")).toBe("false")
  expect(selection("b.txt").getAttribute("aria-pressed")).toBe("true")
  expect(selection("c.txt").getAttribute("aria-pressed")).toBe("true")
  expect(posts.mock.calls.map(([payload]) => payload.path)).toEqual(["a.txt", "b.txt"])

  await confirmCopy()
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("No files copied."))
  expect(posts).toHaveBeenCalledTimes(2)
  expect(selection("b.txt").getAttribute("aria-pressed")).toBe("true")
  await user.click(selection("b.txt"))
  await confirmCopy()
  await screen.findByText(/Copied 1\/1 files to dest/)
  expect(posts.mock.calls.map(([payload]) => payload.path)).toEqual(["a.txt", "b.txt", "c.txt"])
  expect(selection("c.txt").getAttribute("aria-pressed")).toBe("false")
})
