import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { LocalAgentOperationsPanel } from "@/app/local-agent/operations-panel"
import { SSHConnectionsPanel } from "@/app/local-agent/ssh-connections-panel"

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const status = {
  version: 1, observedAt: "2026-12-05T05:00:00Z",
  agent: { state: "running", pid: 123, uptimeSeconds: 100, sourceSha: "a".repeat(40), supportsPause: true },
  ssh: { state: "running", pid: 124, uptimeSeconds: 100, listen: "open", address: "192.168.0.16", port: 8022 },
  intake: "active", current: [], recent: [], claims: 0, results: 0, remoteQueue: "not-checked",
}

it("cancels Agent stop and blocks a stale confirmation when a new claim appears", async () => {
  let data: object = status
  const requests = vi.fn<(url: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<object> }>>(
    async () => ({ ok: true, json: async () => data }),
  )
  vi.stubGlobal("fetch", requests)
  const user = userEvent.setup()
  const view = render(<LocalAgentOperationsPanel refreshToken={0} />)
  await user.click(await screen.findByRole("button", { name: "Stop Agent" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Stop Local Agent" })).getByRole("button", { name: "Cancel" }))
  await user.click(screen.getByRole("button", { name: "Stop Agent" }))
  await screen.findByRole("dialog")
  data = { ...status, current: [{ id: "new-claim", since: null }] }
  view.rerender(<LocalAgentOperationsPanel refreshToken={1} />)
  await waitFor(() => expect((screen.getByRole("button", { name: "Stop Agent" }) as HTMLButtonElement).disabled).toBe(true))
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(requests.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
})

it("sends one exact dedicated SSH restart only after confirmation", async () => {
  const requests = vi.fn<(url: string, init?: RequestInit) => Promise<{ ok: boolean; json: () => Promise<object> }>>(
    async () => ({ ok: true, json: async () => status }),
  )
  vi.stubGlobal("fetch", requests)
  const user = userEvent.setup()
  render(<LocalAgentOperationsPanel refreshToken={0} scope="ssh" />)
  await user.click(await screen.findByRole("button", { name: "Restart SSH" }))
  const dialog = await screen.findByRole("dialog", { name: "Restart SSH" })
  expect(requests.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
  await user.click(within(dialog).getByRole("button", { name: "Restart" }))
  await waitFor(() => expect(requests.mock.calls.filter(call => call[1]?.method === "POST").map(call => JSON.parse(String(call[1]?.body)))).toEqual([
    { action: "local-agent-operations", name: "ssh-restart" },
  ]))
})

it("names the saved SSH profile and deletes only the selected ID after confirmation", async () => {
  const profile = { id: "11111111-1111-4111-8111-111111111111", name: "Example LAN", host: "example.test", username: "test", port: 22 }
  const data = { connections: [profile], activeSession: null, terminal: { running: false, url: null } }
  const requests = vi.fn(async (_url: string, init?: RequestInit) => ({
    ok: true, json: async () => init?.method === "POST" ? {} : data,
  }))
  vi.stubGlobal("fetch", requests)
  const user = userEvent.setup()
  render(<SSHConnectionsPanel />)
  await screen.findByRole("option", { name: profile.name })
  await user.selectOptions(screen.getByRole("combobox", { name: "Saved profile" }), profile.id)
  await user.click(screen.getByRole("button", { name: "Delete" }))
  const dialog = await screen.findByRole("dialog", { name: "Delete SSH connection" })
  expect(within(dialog).getByText(/Example LAN/)).toBeTruthy()
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
  expect(requests.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(0)
  await user.click(screen.getByRole("button", { name: "Delete" }))
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }))
  await waitFor(() => expect(requests.mock.calls.filter(call => call[1]?.method === "POST").map(call => JSON.parse(String(call[1]?.body)))).toEqual([
    { action: "ssh-profile", name: "delete", path: profile.id },
  ]))
})

it("keeps SSH Disconnect available without embedding an unavailable listener", async () => {
  const profile = { id: "11111111-1111-4111-8111-111111111111", name: "Example LAN", host: "example.test", username: "test", port: 22 }
  let running = true
  const requests = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") running = false
    return { ok: true, json: async () => ({
      connections: [profile], activeSession: running ? profile.id : null,
      terminal: { running, url: null },
    }) }
  })
  vi.stubGlobal("fetch", requests)
  const user = userEvent.setup()
  render(<SSHConnectionsPanel />)
  await screen.findByText("Terminal unavailable")
  expect(screen.queryByTitle("PocketHost SSH interactive terminal")).toBeNull()
  await user.selectOptions(screen.getByRole("combobox", { name: "Saved profile" }), profile.id)
  expect((screen.getByRole("button", { name: "Connect" }) as HTMLButtonElement).disabled).toBe(true)
  await user.click(screen.getByRole("button", { name: "Disconnect terminal" }))
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Disconnect" }))
  await screen.findByText("Disconnected")
  expect(requests.mock.calls.filter(call => call[1]?.method === "POST").map(call => JSON.parse(String(call[1]?.body)))).toEqual([
    { action: "terminal", name: "stop" },
  ])
})
