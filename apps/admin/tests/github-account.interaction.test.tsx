import { afterEach, describe, expect, it, vi } from "vitest"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import { renderWithToast } from "./helpers/render-with-toast"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"

const token = "github_pat_fixture_not_a_real_credential_123456"
const connected = { configured: true, login: "fixture", repositories: [
  { name: "fixture/private", private: true },
], complete: true }
afterEach(() => vi.unstubAllGlobals())

describe("GitHub repository access", () => {
  it("reads local status without remote operations and connects only on user action", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ configured: false, login: null }) })
      .mockResolvedValueOnce({ ok: true, json: async () => connected })
    vi.stubGlobal("fetch", fetcher)
    renderWithToast(<GitHubAccountPanel refreshToken={0} />)
    const input = screen.getByLabelText("Fine-grained GitHub token") as HTMLInputElement
    await waitFor(() => expect(input.disabled).toBe(false))
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(input.type).toBe("password")
    fireEvent.change(input, { target: { value: token } })
    fireEvent.click(screen.getByRole("button", { name: "Connect", exact: true }))
    await screen.findByText("1 accessible repositories")
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({
      action: "github-account", name: "connect", content: token,
    })
    expect(input.value).toBe("")
    expect(screen.getByText("Account: fixture")).toBeTruthy()
  })

  it("retains saved account and reports failed connection test without claiming success", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ configured: true, login: "fixture" }) })
      .mockResolvedValueOnce({ ok: false })
    vi.stubGlobal("fetch", fetcher)
    renderWithToast(<GitHubAccountPanel refreshToken={0} />)
    await screen.findByText("GitHub configured locally · not verified")
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }))
    await screen.findByText("GitHub connection unconfirmed")
    expect(screen.getByText("Account: fixture")).toBeTruthy()
    expect(screen.queryByText("GitHub connection verified")).toBeNull()
  })
})
