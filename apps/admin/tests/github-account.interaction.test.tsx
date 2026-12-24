import { afterEach, describe, expect, it, vi } from "vitest"
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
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
    const user = userEvent.setup()
    expect(input.form).toBeTruthy()
    await user.type(input, token)
    await user.keyboard("{Enter}")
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


it("allows entering a token during the initial read without permitting an early write", async () => {
  let finish!: (value: { ok: boolean; json: () => Promise<unknown> }) => void
  const fetcher = vi.fn(() => new Promise(resolve => { finish = resolve }))
  vi.stubGlobal("fetch", fetcher)
  renderWithToast(<GitHubAccountPanel refreshToken={0} />)
  const input = screen.getByLabelText("Fine-grained GitHub token") as HTMLInputElement
  expect(input.disabled).toBe(false)
  fireEvent.change(input, { target: { value: token } })
  expect((screen.getByRole("button", { name: "Connect", exact: true }) as HTMLButtonElement).disabled).toBe(true)
  expect(fetcher).toHaveBeenCalledTimes(1)
  await act(async () => { finish({ ok: true, json: async () => ({ configured: false, login: null }) }) })
  expect(input.value).toBe(token)
  expect((screen.getByRole("button", { name: "Connect", exact: true }) as HTMLButtonElement).disabled).toBe(false)
})

it("offers one pinned Python configuration action and keeps GitHub management secondary", async () => {
  const sha = "a".repeat(40)
  const onSelectPython = vi.fn()
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ configured: true, login: "fixture" }) })
    .mockResolvedValueOnce({ ok: true, json: async () => connected })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ branches: [{ name: "main", commit: sha }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ directory: "", commit: sha, markers: ["requirements.txt"], directories: ["app"] }) })
  vi.stubGlobal("fetch", fetcher)
  renderWithToast(<GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut
    onSelectPython={onSelectPython} onManageConnection={vi.fn()} />)
  const repository = await screen.findByRole("combobox", { name: "Repository" })
  const user = userEvent.setup()
  await user.keyboard("{Tab}")
  repository.focus()
  await user.keyboard("{ArrowDown}")
  await user.click(await screen.findByRole("option", { name: /fixture\/private/ }))
  const review = await screen.findByRole("button", { name: "Review configuration" })
  expect(screen.queryByRole("button", { name: "Analyze project" })).toBeNull()
  expect(screen.getByRole("button", { name: "Choose subdirectory" })).toBeTruthy()
  expect(review.compareDocumentPosition(screen.getByRole("button", { name: "Manage GitHub connection" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  fireEvent.click(review)
  expect(onSelectPython).toHaveBeenCalledWith({ repository: "fixture/private", commit: sha, directory: "" })
  expect(fetcher).toHaveBeenCalledTimes(4)
})
