import { afterEach, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { TermuxFileExplorer } from "@/app/termux/full-files"

afterEach(() => vi.unstubAllGlobals())

it.each(["saved", "different", "unreadable"] as const)("checks saved bytes after a lost reply: %s", async outcome => {
  const posts: string[] = []
  let disk = "old text"
  vi.stubGlobal("fetch", vi.fn(async (url: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      const body = JSON.parse(String(options.body))
      posts.push(body.name)
      if (body.name === "read") {
        if (outcome === "unreadable" && posts.includes("save")) throw new TypeError("Unavailable")
        return { ok: true, json: async () => ({ content: disk }) }
      }
      if (outcome === "saved") disk = body.content
      throw new TypeError("Reply lost")
    }
    const params = new URL(url, "http://localhost").searchParams
    if (params.get("mode") === "file-roots")
      return { ok: true, json: async () => ({ roots: [{ id: "home", available: true }] }) }
    const entries = params.get("root") === "home" ? [{ name: "edit.txt", kind: "file", bytes: 8 }] : []
    return { ok: true, json: async () => ({ path: params.get("path") ?? "", entries, truncated: false }) }
  }))
  const user = userEvent.setup()
  render(<TermuxFileExplorer />)
  await user.click(await screen.findByRole("button", { name: "Open file edit.txt" }))
  const input = screen.getByRole("textbox", { name: "Termux text editor" }) as HTMLTextAreaElement
  await user.clear(input)
  await user.type(input, "new text")
  await user.click(screen.getByRole("button", { name: "Save text", exact: true }))
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save text", exact: true }))
  if (outcome === "saved") {
    await screen.findByText("Saved text verified by reading the file.")
  } else {
    expect((await screen.findByRole("alert")).textContent).toContain(
      outcome === "different" ? "Saved text differs" : "Could not read the file",
    )
    expect(input.value).toBe("new text")
    expect(screen.queryByRole("button", { name: "Save text", exact: true })).toBeNull()
    await user.click(screen.getByRole("button", { name: "Check saved text" }))
    await screen.findByRole("alert")
    expect(screen.queryByRole("dialog")).toBeNull()
  }
  expect(posts).toEqual(outcome === "saved" ? ["read", "save", "read"] : ["read", "save", "read", "read"])
})
