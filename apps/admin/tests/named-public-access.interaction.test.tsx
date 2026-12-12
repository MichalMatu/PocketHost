import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, it, vi } from "vitest"
import { MemoryRouter } from "react-router-dom"
import { StaticPublicAccessPanel } from "@/app/sites/static-public-access-panel"
import { renderWithToast as render } from "./helpers/render-with-toast"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
const siteId = "site-" + "a".repeat(32)
const zoneId = "b".repeat(32)
const hostname = "fixture.example.test"
const empty = { publications: [], enabled: true, tunnel: null }
const stopped = { siteId, state: "stopped", url: null, reason: null }
const named = {
  id: "00000000-0000-4000-8000-000000000001", kind: "site", siteId, mode: "named",
  hostname, zoneId, dnsRecordId: "c".repeat(32), desired: "published", phase: "published",
  url: "https://" + hostname, application: "ready", connector: "running", https: "reachable",
}

it("selects a domain, previews the exact URL and mutates only after confirmation", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith("/named-zones")) return { ok: true, json: async () => ({ zones: [{ id: zoneId, name: "example.test" }] }) }
    if (path.endsWith("/named-publications")) {
      const body = JSON.parse(String(init.body))
      expect(init.method).toBe("POST")
      expect(init.headers).toMatchObject({ "X-PocketHost-Intent": "public-static" })
      return { ok: true, json: async () => body.action === "publish" ? { ...empty, publications: [named] } : empty }
    }
    expect(path).toBe("/api/v1/sites/" + siteId + "/publication")
    return { ok: true, json: async () => ({ publication: stopped, named: empty }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><StaticPublicAccessPanel siteId={siteId} siteName="Fixture" running /></MemoryRouter>)
  const mode = await screen.findByLabelText("Publication mode")
  expect(fetcher).toHaveBeenCalledTimes(1)
  await user.click(mode)
  await user.click(await screen.findByRole("option", { name: "Own domain" }))
  expect(mode.textContent).toContain("Own domain")
  const domain = await screen.findByLabelText("Cloudflare domain")
  await waitFor(() => expect((domain as HTMLButtonElement).disabled).toBe(false))
  await user.click(domain)
  await user.click(await screen.findByRole("option", { name: "example.test" }))
  expect(domain.textContent).toContain("example.test")
  expect(domain.textContent).not.toContain(zoneId)
  const input = screen.getByLabelText("Subdomain (optional)")
  fireEvent.change(input, { target: { value: "fixture" } })
  expect(screen.getByText("https://" + hostname)).toBeTruthy()
  expect(fetcher.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(0)
  fireEvent.click(screen.getByRole("button", { name: "Publish to Internet" }))
  const dialog = screen.getByRole("dialog")
  expect(within(dialog).getByText(/fixture\.example\.test/)).toBeTruthy()
  fireEvent.click(within(dialog).getByRole("button", { name: "Publish", exact: true }))
  const link = await screen.findByRole("link", { name: "Open public site" })
  expect(link.getAttribute("href")).toBe("https://" + hostname)
  fireEvent.click(screen.getByRole("button", { name: "Unpublish" }))
  await waitFor(() => expect(screen.queryByRole("link", { name: "Open public site" })).toBeNull())
  expect(fetcher.mock.calls.filter(([, init]) => init.method === "POST").map(([, init]) => JSON.parse(String(init.body)))).toEqual([
    { action: "publish", approved: true, siteId, zoneId, subdomain: "fixture" },
    { action: "unpublish", approved: true, siteId },
  ])
})

it.each(["node", "python"] as const)("shows a retained named %s domain while the application is offline", async kind => {
  const id = kind + "-" + "a".repeat(32)
  const snapshot = { ...empty, publications: [{ ...named, kind, siteId: id, application: "unavailable", https: "unverified" }] }
  const data = { publication: { ...stopped, siteId: id }, enabled: true, named: snapshot }
  const read = vi.fn(async () => data)
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => data })))
  render(<MemoryRouter><StaticPublicAccessPanel kind={kind} siteId={id} running={false} nodeRead={read} pythonToken="fixture-token" /></MemoryRouter>)
  expect((await screen.findByRole("link", { name: "Open public site" })).getAttribute("href")).toBe("https://" + hostname)
  expect(screen.getByText(/App unavailable/)).toBeTruthy()
  expect((screen.getByRole("button", { name: "Unpublish" }) as HTMLButtonElement).disabled).toBe(false)
  expect(screen.queryByRole("button", { name: "Publish to Internet" })).toBeNull()
})

it("reads back a refused hostname without repeating the mutation and keeps the selected domain", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn(async (path: string, init: RequestInit) => {
    if (path.endsWith("/named-zones")) return { ok: true, json: async () => ({ zones: [{ id: zoneId, name: "example.test" }] }) }
    if (path.endsWith("/named-publications")) {
      if (init.method === "POST") return { ok: false, status: 409, json: async () => ({ error: "named-publication-conflict" }) }
      return { ok: true, json: async () => empty }
    }
    return { ok: true, json: async () => ({ publication: stopped, named: empty }) }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<MemoryRouter><StaticPublicAccessPanel siteId={siteId} siteName="Fixture" running /></MemoryRouter>)
  await user.click(await screen.findByLabelText("Publication mode"))
  await user.click(await screen.findByRole("option", { name: "Own domain" }))
  const domain = await screen.findByLabelText("Cloudflare domain")
  await waitFor(() => expect((domain as HTMLButtonElement).disabled).toBe(false))
  await user.click(domain)
  await user.click(await screen.findByRole("option", { name: "example.test" }))
  const input = screen.getByLabelText("Subdomain (optional)") as HTMLInputElement
  fireEvent.change(input, { target: { value: "taken" } })
  fireEvent.click(screen.getByRole("button", { name: "Publish to Internet" }))
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Publish", exact: true }))
  await waitFor(() => expect(fetcher.mock.calls.filter(([path, init]) => path.endsWith("/named-publications") && init.method === "GET")).toHaveLength(1))
  await waitFor(() => expect((screen.getByRole("button", { name: "Publish to Internet" }) as HTMLButtonElement).disabled).toBe(false))
  expect(input.value).toBe("taken")
  expect(domain.textContent).toContain("example.test")
  expect(fetcher.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(1)
  fireEvent.change(input, { target: { value: "available" } })
  expect(screen.getByText("https://available.example.test")).toBeTruthy()
})
