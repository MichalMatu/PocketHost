import type { ReactNode } from "react"
import { afterEach, expect, it, vi } from "vitest"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { Link, MemoryRouter, Route, Routes } from "react-router-dom"
import SecurityPage from "@/app/security/page"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import ProjectsPage from "@/app/projects/page"
import { getHostingOwnerToken, lockHostingOwner, unlockHostingOwner, type HostingSecurity } from "@/app/security/hosting-session"

vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children, title }: { children: ReactNode; title?: string }) => <main><h1>{title}</h1>{children}</main>,
}))

const TOKEN = "A".repeat(40)
const endpoint = "/api/v1/termux-admin?mode=hosting-security"
const protectedStatus: HostingSecurity = {
  mode: "protected", selectedMode: "protected", policyValid: true, configured: true,
  authorized: false, nodeEnabled: true, pythonEnabled: true, localControl: false, restartRequired: false,
}
const header = (options?: RequestInit) => (options?.headers as Record<string, string> | undefined)?.["X-PocketHost-Node-Owner"]
afterEach(() => { lockHostingOwner(); vi.unstubAllGlobals() })

it("unlocks hosting once in Security and shares the tab session across Node and Python", async () => {
  const calls = vi.fn(async (url: string, options?: RequestInit) => {
    if (url === endpoint) return { ok: true, json: async () => ({ ...protectedStatus, authorized: header(options) === TOKEN }) }
    if (url === "/api/v1/node-projects" || url === "/api/v1/python-projects/")
      return { ok: true, json: async () => ({ projects: [], accessMode: "protected" }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", calls)
  const user = userEvent.setup()
  render(<MemoryRouter initialEntries={["/projects"]}>
    <nav><Link to="/projects">Open Node</Link><Link to="/projects?runtime=python">Open Python</Link><Link to="/security">Open Security</Link></nav>
    <Routes><Route path="/projects" element={<ProjectsPage />} /><Route path="/security" element={<SecurityPage />} /></Routes>
  </MemoryRouter>)
  const securityLink = await screen.findByRole("link", { name: "Security" })
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  expect(screen.queryByText("Node.js owner access")).toBeNull()
  await user.click(securityLink)
  await user.type(await screen.findByLabelText("Owner token"), TOKEN)
  await user.click(screen.getByRole("button", { name: "Unlock management" }))
  await screen.findByText("Owner access unlocked.")
  expect(getHostingOwnerToken()).toBe(TOKEN)
  await user.click(screen.getByRole("link", { name: "Open Node" }))
  await waitFor(() => expect(calls.mock.calls.some(([url, opts]) => url === "/api/v1/node-projects" && header(opts) === TOKEN)).toBe(true))
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  await user.click(screen.getByRole("link", { name: "Open Python" }))
  await screen.findByText("No Python applications.")
  expect(calls.mock.calls.some(([url, opts]) => url === "/api/v1/python-projects/" && header(opts) === TOKEN)).toBe(true)
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  expect(screen.queryByRole("link", { name: "Security" })).toBeNull()
  await user.click(screen.getByRole("link", { name: "Open Security" }))
  await user.click(await screen.findByRole("button", { name: "Lock" }))
  expect(getHostingOwnerToken()).toBe("")
  await user.click(screen.getByRole("link", { name: "Open Python" }))
  expect(await screen.findByRole("link", { name: "Security" })).toBeTruthy()
  expect(screen.queryByLabelText("Owner token")).toBeNull()
})

it("shows Trusted LAN without any token form or LAN policy mutation control", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => ({
    ok: true, json: async () => ({
      ...protectedStatus, mode: "trusted-lan", selectedMode: "trusted-lan", configured: false, authorized: true,
    }),
  })))
  render(<MemoryRouter><SecurityPage /></MemoryRouter>)
  await screen.findByText("Trusted LAN")
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  expect(screen.queryByRole("button", { name: "Select Protected" })).toBeNull()
})

it("selects a different mode only from host controls and does not claim it is active before restart", async () => {
  const status = { ...protectedStatus, localControl: true, configured: false, nodeEnabled: false }
  const calls = vi.fn(async (_url: string, options?: RequestInit) => ({
    ok: true, json: async () => options?.method === "POST"
      ? { ...status, selectedMode: "trusted-lan", restartRequired: true }
      : status,
  }))
  vi.stubGlobal("fetch", calls)
  const user = userEvent.setup()
  render(<MemoryRouter><SecurityPage /></MemoryRouter>)
  await user.click(await screen.findByRole("button", { name: "Select Trusted LAN" }))
  expect(calls.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0)
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Select Trusted LAN" }))
  await screen.findByText("Selected: Trusted LAN · panel restart required.")
  expect(screen.getByText("Protected", { exact: true })).toBeTruthy()
  expect(calls.mock.calls.filter(([, options]) => options?.method === "POST").map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
    { action: "hosting-security-policy", path: "protected", name: "trusted-lan" },
  ])
})

it("cannot restore an owner session from a late response after Lock", async () => {
  let complete: ((value: { ok: boolean; json: () => Promise<HostingSecurity> }) => void) | undefined
  vi.stubGlobal("fetch", vi.fn(() => new Promise(resolve => { complete = resolve })))
  const pending = unlockHostingOwner(TOKEN)
  lockHostingOwner()
  complete?.({ ok: true, json: async () => ({ ...protectedStatus, authorized: true }) })
  await expect(pending).rejects.toThrow("Owner session changed.")
  expect(getHostingOwnerToken()).toBe("")
})

it("uses one administrator session across Security, protected Node and Python without a legacy owner token", async () => {
  const account = { state: "configured" as const, authenticated: true as const, localControl: false, username: "owner" }
  const calls = vi.fn(async (url: string, options?: RequestInit) => {
    if (header(options)) throw new Error("Unexpected legacy owner token")
    if (url === endpoint) return { ok: true, json: async () => ({ ...protectedStatus, configured: false, authorized: true }) }
    if (url === "/api/v1/node-projects" || url === "/api/v1/python-projects/")
      return { ok: true, json: async () => ({ projects: [], accessMode: "protected" }) }
    return { ok: false, status: 404 }
  })
  vi.stubGlobal("fetch", calls)
  const user = userEvent.setup()
  render(<PanelAuthContext.Provider value={{ status: account, refresh: async () => account }}>
    <MemoryRouter initialEntries={["/security"]}>
      <nav><Link to="/projects">Open Node</Link><Link to="/projects?runtime=python">Open Python</Link></nav>
      <Routes><Route path="/projects" element={<ProjectsPage />} /><Route path="/security" element={<SecurityPage />} /></Routes>
    </MemoryRouter>
  </PanelAuthContext.Provider>)
  await waitFor(() => expect(calls.mock.calls.some(([url]) => url === endpoint)).toBe(true))
  expect(screen.queryByRole("heading", { name: "Hosting access" })).toBeNull()
  expect(screen.queryByLabelText("Owner token")).toBeNull()
  expect(screen.getByRole("button", { name: "Sign out" })).toBeTruthy()
  await user.click(screen.getByRole("link", { name: "Open Node" }))
  await waitFor(() => expect(calls.mock.calls.some(([url]) => url === "/api/v1/node-projects")).toBe(true))
  await user.click(screen.getByRole("link", { name: "Open Python" }))
  await screen.findByText("No Python applications.")
  expect(screen.queryByText("Management locked ·")).toBeNull()
  expect(getHostingOwnerToken()).toBe("")
  expect(calls.mock.calls.every(([, options]) => !header(options))).toBe(true)
})
