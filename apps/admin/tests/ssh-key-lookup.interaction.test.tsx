import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import { SshKeyLookup } from "@/app/termux/ssh-key-lookup"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(["missing", "unverified", "changed", "sign-in"] as const)("offers no removal after a %s lookup", async state => {
  const remove = vi.fn<(value: string) => Promise<void>>(async () => {})
  const add = vi.fn()
  const fp = "SHA256:" + "A".repeat(43)
  const fetcher = vi.fn(async () => ({
    ok: state !== "sign-in",
    status: state === "sign-in" ? 401 : 200,
    json: async () => ({ version: 1, keyMode: state === "changed" ? "managed" : "shared",
      presence: state === "missing" ? "missing" : state === "unverified" ? "unverified" : "present" }),
  }))
  vi.stubGlobal("fetch", fetcher)
  render(<SshKeyLookup keyMode="shared" removable={[fp]} onRemove={remove} onAdd={add} />)
  fireEvent.change(screen.getByLabelText("Public key fingerprint"), { target: { value: fp } })
  fireEvent.click(screen.getByRole("button", { name: "Check key" }))
  await screen.findByText({
    missing: /Not found in the active list/,
    unverified: /Could not check the active list/,
    changed: /The active list changed/,
    "sign-in": /Sign in to PocketHost/,
  }[state])
  expect(screen.queryByRole("button", { name: "Remove checked key" })).toBeNull()
  if (state === "missing") {
    fireEvent.click(screen.getByRole("button", { name: "Show Termux setup" }))
    expect(add).toHaveBeenCalledOnce()
  } else expect(screen.queryByRole("button", { name: "Show Termux setup" })).toBeNull()
  expect(remove).not.toHaveBeenCalled()
  expect(fetcher).toHaveBeenCalledOnce()
})
