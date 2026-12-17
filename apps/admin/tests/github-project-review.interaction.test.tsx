import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { renderWithToast } from "./helpers/render-with-toast"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"

const commit = "a".repeat(40)
const account = { configured: true, login: "fixture" }
const root = { commit, directory: "", directories: ["ops"], markers: [] }
const directory = { commit, directory: "ops", directories: [], markers: ["package.json"] }
const analyzed = {
  ...directory,
  analysis: {
    type: "node", name: "fixture-ops", packageManager: "pnpm", declaredManager: "pnpm@11",
    locks: [], nodeEngine: ">=24", start: "tsx src/server.ts", build: null,
    requirements: [{ name: "fastify", version: "5.6.2", kind: "runtime" }],
    environmentExample: false, blockers: ["npm-lockfile-required", "pockethost-entrypoint-required"],
  },
}
afterEach(() => vi.unstubAllGlobals())

it("reuses the connected account for pinned analysis without exposing account mutations or creating a project", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => account })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...account, repositories: [{ name: "fixture/private", private: true }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ branches: [{ name: "main", commit }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => root })
    .mockResolvedValueOnce({ ok: true, json: async () => directory })
    .mockResolvedValueOnce({ ok: true, json: async () => analyzed })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...analyzed, analysis: { ...analyzed.analysis, packageManager: "npm", declaredManager: "npm@11", locks: ["package-lock.json"], start: "node server.mjs", blockers: [] } }) })
    .mockResolvedValueOnce({ ok: false })
  vi.stubGlobal("fetch", fetcher)
  const manage = vi.fn()
  const select = vi.fn()
  renderWithToast(<MemoryRouter><GitHubAccountPanel refreshToken={0} onboarding onManageConnection={manage} onSelectNode={select} /></MemoryRouter>)
  const load = screen.getByRole("button", { name: "Load repositories" }) as HTMLButtonElement
  await waitFor(() => expect(load.disabled).toBe(false))
  expect(screen.queryByLabelText("Fine-grained GitHub token")).toBeNull()
  expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(1)
  await user.click(screen.getByRole("button", { name: "Manage GitHub connection" }))
  expect(manage).toHaveBeenCalledTimes(1)
  expect(fetcher).toHaveBeenCalledTimes(1)
  await user.click(load)
  await screen.findByText("1 accessible repositories")
  await user.click(screen.getByLabelText("Repository"))
  await user.click(await screen.findByRole("option", { name: "fixture/private · Private" }))
  await user.click(await screen.findByLabelText("Branch"))
  await user.click(await screen.findByRole("option", { name: "main" }))
  await screen.findByText("Detected files: none")
  await user.click(screen.getByLabelText("Project directory"))
  await user.click(await screen.findByRole("option", { name: "ops" }))
  await screen.findByText("Detected files: package.json")
  await user.click(screen.getByRole("button", { name: "Analyze project" }))
  await screen.findByRole("heading", { name: "Project analysis: fixture-ops" })
  expect(screen.getByText("Preparation required")).toBeTruthy()
  expect(screen.getByText("A compatible npm package-lock.json is required.")).toBeTruthy()
  expect(screen.getByText("Declared dependencies (1)")).toBeTruthy()
  expect(JSON.parse(String(fetcher.mock.calls[5]?.[1]?.body))).toEqual({
    action: "github-account", name: "analyze", path: "fixture/private", destination: commit, root: "ops",
  })
  expect(screen.queryByRole("button", { name: "Continue to application setup" })).toBeNull()
  await user.click(screen.getByRole("button", { name: "Analyze project" }))
  await user.click(await screen.findByRole("button", { name: "Continue to application setup" }))
  expect(select).toHaveBeenCalledWith({ repository: "fixture/private", commit, directory: "ops" })
  fireEvent.click(screen.getByRole("button", { name: "Analyze project" }))
  await waitFor(() => expect(screen.queryByRole("region", { name: "Project analysis" })).toBeNull())
  expect(fetcher.mock.calls.every(call => !String(call[0]).includes("/node-projects"))).toBe(true)
})

it("loads a complete single-branch repository at its pinned root without creating a project", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => account })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...account, repositories: [{ name: "fixture/app", private: true }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ branches: [{ name: "release", commit }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => root })
  vi.stubGlobal("fetch", fetcher)
  const select = vi.fn()
  renderWithToast(<MemoryRouter><GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut onSelectPython={select} /></MemoryRouter>)
  await screen.findByText("1 accessible repositories")
  await user.click(screen.getByLabelText("Repository"))
  await user.click(await screen.findByRole("option", { name: "fixture/app · Private" }))
  await screen.findByText("Detected files: none")
  expect(JSON.parse(String(fetcher.mock.calls[3]?.[1]?.body))).toEqual({
    action: "github-account", name: "directory", path: "fixture/app", destination: commit, root: "",
  })
  expect(select).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Continue to configuration" }))
  expect(select).toHaveBeenCalledWith({ repository: "fixture/app", commit, directory: "" })
  expect(fetcher).toHaveBeenCalledTimes(4)
})

it("automatically reviews the exact GitHub source without guessing a mixed runtime or creating anything", async () => {
  const user = userEvent.setup()
  const mixed = { ...root, markers: ["package.json", "package-lock.json", "requirements.txt"] }
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => account })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...account, repositories: [{ name: "fixture/mixed", private: true }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ branches: [{ name: "main", commit }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({
      ...mixed, analysis: { ...analyzed.analysis, packageManager: "npm", declaredManager: "npm@11", locks: ["package-lock.json"], start: "node server.mjs", blockers: [] },
    }) })
  vi.stubGlobal("fetch", fetcher)
  const selectNode = vi.fn()
  const selectPython = vi.fn()
  renderWithToast(<MemoryRouter><GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut
    autoAnalyzeProject onSelectNode={selectNode} onSelectPython={selectPython} /></MemoryRouter>)
  await screen.findByText("1 accessible repositories")
  await user.click(screen.getByLabelText("Repository"))
  await user.click(await screen.findByRole("option", { name: "fixture/mixed · Private" }))
  await screen.findByText(/This directory has Node.js and Python files/)
  expect(screen.queryByRole("button", { name: "Analyze project" })).toBeNull()
  expect(screen.getByRole("button", { name: "Review Node.js setup" })).toBeTruthy()
  expect(selectNode).not.toHaveBeenCalled()
  expect(selectPython).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Review as Python application" }))
  expect(selectPython).toHaveBeenCalledWith({ repository: "fixture/mixed", commit, directory: "" })
  expect(JSON.parse(String(fetcher.mock.calls[3]?.[1]?.body))).toEqual({
    action: "github-account", name: "analyze", path: "fixture/mixed", destination: commit, root: "",
  })
  expect(fetcher).toHaveBeenCalledTimes(4)
})

it("keeps the pinned directory available after failed automatic analysis and offers a retry", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => account })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...account, repositories: [{ name: "fixture/unknown", private: true }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ branches: [{ name: "main", commit }], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...analyzed, directory: "", commit: "b".repeat(40) }) })
    .mockResolvedValueOnce({ ok: true, json: async () => root })
  vi.stubGlobal("fetch", fetcher)
  renderWithToast(<MemoryRouter><GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut
    autoAnalyzeProject onSelectNode={vi.fn()} onSelectPython={vi.fn()} /></MemoryRouter>)
  await screen.findByText("1 accessible repositories")
  await user.click(screen.getByLabelText("Repository"))
  await user.click(await screen.findByRole("option", { name: "fixture/unknown · Private" }))
  await screen.findByText("Detected files: none")
  expect(screen.getByText(/Project type could not be verified/)).toBeTruthy()
  expect(screen.getByRole("button", { name: "Retry project analysis" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Review Node.js setup" })).toBeNull()
  expect(JSON.parse(String(fetcher.mock.calls[4]?.[1]?.body))).toEqual({
    action: "github-account", name: "directory", path: "fixture/unknown", destination: commit, root: "",
  })
})

it("reviews an exact external repository link without creating a project", async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => account })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ ...account, repositories: [], complete: true }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({
      ...root, markers: ["package.json", "package-lock.json"], analysis: {
        ...analyzed.analysis, packageManager: "npm", declaredManager: null, locks: ["package-lock.json"],
        start: "npm run start-server", blockers: ["pockethost-entrypoint-required"],
      },
    }) })
  vi.stubGlobal("fetch", fetcher)
  const onSelectNode = vi.fn()
  const onSelectPython = vi.fn()
  renderWithToast(<MemoryRouter><GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut
    autoAnalyzeProject onSelectNode={onSelectNode} onSelectPython={onSelectPython} /></MemoryRouter>)
  await screen.findByText("0 accessible repositories")
  const input = screen.getByRole("textbox", { name: "GitHub repository link" })
  const review = screen.getByRole("button", { name: "Review repository" })
  await user.type(input, "https://github.com.invalid/fixture/public")
  await user.click(review)
  expect(screen.getByText(/Enter a GitHub repository link/)).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(2)
  await user.clear(input)
  await user.type(input, "https://github.com/fixture/public/tree/" + commit)
  await user.click(review)
  expect(await screen.findByText("Preparation required")).toBeTruthy()
  expect(JSON.parse(String(fetcher.mock.calls[2]?.[1]?.body))).toEqual({
    action: "github-account", name: "analyze", path: "fixture/public", destination: commit, root: "",
  })
  expect(screen.queryByRole("button", { name: "Review as Python application" })).toBeNull()
  expect(onSelectNode).not.toHaveBeenCalled()
  expect(onSelectPython).not.toHaveBeenCalled()
})
