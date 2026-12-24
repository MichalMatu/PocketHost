import * as React from "react"
import { afterEach, expect, it, vi } from "vitest"
import { screen, waitFor, within } from "@testing-library/react"
import { renderWithToast as render } from "./helpers/render-with-toast"
import userEvent from "@testing-library/user-event"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { packSelectedZip } from "@/app/termux/zip-create"
vi.mock("@/components/layouts/base-layout", () => ({
  BaseLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}))
import ProjectsPage from "@/app/projects/page"

const api = "/api/v1/node-projects"
const id = "node-" + "a".repeat(32)
const release = "r-" + "b".repeat(32)
const pkg = { name: "fixture", version: "1.0.0", scripts: { start: "node server.mjs" }, dependencies: { "is-odd": "3.0.1" } }
const lock = { name: "fixture", version: "1.0.0", lockfileVersion: 3, packages: {
  "": { name: "fixture", version: "1.0.0", dependencies: pkg.dependencies },
  "node_modules/is-odd": { version: "3.0.1", resolved: "https://registry.npmjs.org/is-odd/-/is-odd-3.0.1.tgz", integrity: "sha512-" + "A".repeat(86) + "==" },
} }
const serverSource = "console.log('onboarding fixture')"
const extraFiles = { "index.html": "<main>Fixture</main>" }
const selection = { repository: "fixture/private", commit: "a".repeat(40), directory: "ops", draftWithoutLock: true as const }
afterEach(() => vi.unstubAllGlobals())

function setup(pinned = false, restorable = false, matchingPinned = false) {
  const pinnedSource = matchingPinned
    ? { repository: selection.repository, commit: selection.commit, directory: selection.directory }
    : selection
  const prior = "r-" + "c".repeat(32)
  const restoredSource = "// restored candidate"
  let project = {
    id, name: "Onboarding fixture", kind: "node", state: "created",
    runtime: "not-provisioned", activeRelease: null, candidateRelease: null as string | null,
    previousCandidate: null as string | null, deploymentCount: 0, createdAt: "2026-12-06T12:00:00Z",
  }
  if (restorable) project = { ...project, state: "source-staged", candidateRelease: release, previousCandidate: prior, deploymentCount: 1 }
  const ok = (value: unknown) => ({ ok: true, json: async () => value })
  const requests = vi.fn(async (url: RequestInfo | URL, options?: RequestInit) => {
    const endpoint = String(url)
    if (options?.method === "POST") {
      const body = JSON.parse(String(options.body))
      if (pinned && endpoint === api + "/github/preview") {
        if (matchingPinned) {
          expect(body).toEqual(body.commit ? pinnedSource : { repository: selection.repository })
          return ok({ preview: { ...pinnedSource, source: { packageJson: pkg, packageLock: lock, serverSource },
            plan: { dependencyCount: 1, commands: { build: null } } } })
        }
        expect(body).toEqual(selection)
        return ok({ preview: { ...selection, source: { packageJson: pkg, packageLock: null, serverSource }, plan: null } })
      }
      if (pinned && endpoint === api + "/" + id + "/resolve-lock") {
        expect(body).toEqual({ packageJson: pkg, expectedCandidate: null, expectedRevision: 0 })
        return ok({ lock: { packageLock: lock, candidateRelease: null, revision: 0 } })
      }
      if (restorable && endpoint === api + "/" + id + "/restore-candidate") {
        expect(body).toEqual({ expectedCandidate: release, expectedRevision: 1 })
        project = { ...project, candidateRelease: prior, previousCandidate: release, deploymentCount: 2 }
        return ok({ project })
      }
      if (endpoint === api + "/" + id + "/stage") {
        expect(body).toEqual({ packageJson: pkg, packageLock: lock, serverSource,
          ...(pinned ? {} : { extraFiles }), expectedCandidate: null, expectedRevision: 0 })
        project = { ...project, state: "source-staged", candidateRelease: release, deploymentCount: 1 }
        return ok({ project, unchanged: false })
      }
      throw new Error("Unexpected mutation " + endpoint)
    }
    if (endpoint === api) return ok({ accessMode: "trusted-lan", projects: [project] })
    if (endpoint === api + "/" + id + "/runtime") return ok({ runtime: {
      state: "not-provisioned", desired: "stopped", port: null, lanPort: null,
      activeRelease: null, lastGoodRelease: null, previousGoodRelease: null, history: [],
    }, executionEnabled: true })
    if (endpoint === api + "/" + id + "/plan") return ok({
      plan: { release: project.candidateRelease, port: null, missingTools: [], conflicts: [],
        dependencyCount: 1, allowed: false, reason: "no-candidate" },
      executionEnabled: true,
    })
    if (restorable && endpoint === api + "/" + id + "/source") return ok({ source: {
      release: project.candidateRelease, manifest: JSON.stringify(pkg), lockfile: JSON.stringify(lock),
      serverSource: project.candidateRelease === prior ? restoredSource : serverSource,
      extraFiles: {}, assetFiles: {},
    } })
    if (endpoint === api + "/" + id + "/releases") return ok({ releases: [] })
    throw new Error("Unexpected endpoint " + endpoint)
  })
  vi.stubGlobal("fetch", requests)
  render(<MemoryRouter initialEntries={[{ pathname: "/projects/" + id, search: "?tab=source",
    ...(pinned ? { state: pinnedSource } : {}) }]}><Routes>
    <Route path="/projects" element={<ProjectsPage />}><Route path=":id" element={<></>} /></Route>
  </Routes></MemoryRouter>)
  return { posts: () => requests.mock.calls.filter(([, options]) => options?.method === "POST").map(([url]) => String(url)) }
}

it("keeps a valid ZIP draft when a damaged ZIP is rejected and stages only on explicit action", async () => {
  const { posts } = setup()
  const user = userEvent.setup()
  const method = await screen.findByRole("combobox", { name: "Source", exact: true })
  expect(screen.queryByLabelText("Load Node project ZIP")).toBeNull()
  await user.selectOptions(method, "zip")
  expect(screen.queryByLabelText("Load Node project folder")).toBeNull()
  expect(screen.queryByLabelText("Public GitHub repository")).toBeNull()
  const input = screen.getByLabelText("Load Node project ZIP")
  const files = Object.entries({ "package.json": JSON.stringify(pkg), "package-lock.json": JSON.stringify(lock),
    "server.mjs": serverSource, ...extraFiles }).map(([name, content]) => ({ name, data: new TextEncoder().encode(content) }))
  const bytes = packSelectedZip(files)
  await user.upload(input, new File([bytes], "project.zip", { type: "application/zip" }))
  await screen.findByText("Local project ZIP reviewed. Validate and stage to save its files; no code executed.")
  expect(screen.getByLabelText("Imported frontend files").textContent).toBe("1 additional source file")
  expect(posts()).toEqual([])
  await waitFor(() => expect((method as HTMLSelectElement).disabled).toBe(false))
  await user.selectOptions(method, "folder")
  expect(screen.queryByLabelText("Load Node project ZIP")).toBeNull()
  expect(screen.getByLabelText("Load Node project folder")).toBeTruthy()
  expect(screen.getByLabelText("Imported frontend files").textContent).toBe("1 additional source file")
  expect(posts()).toEqual([])
  await user.selectOptions(method, "zip")
  const damaged = bytes.slice()
  damaged[30 + files[0]!.name.length] ^= 1
  // The success toast can render before the action finally releases the input.
  await waitFor(() => expect((screen.getByLabelText("Load Node project ZIP") as HTMLInputElement).disabled).toBe(false))
  await user.upload(screen.getByLabelText("Load Node project ZIP"), new File([damaged], "damaged.zip", { type: "application/zip" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Replace source draft" })).getByRole("button", { name: "Replace draft" }))
  await screen.findByText("ZIP payload integrity mismatch.")
  expect(screen.getByLabelText("Imported frontend files").textContent).toBe("1 additional source file")
  expect(posts()).toEqual([])
  await waitFor(() => expect((screen.getByRole("button", { name: "Clear imported draft files" }) as HTMLButtonElement).disabled).toBe(false))
  await user.click(screen.getByRole("button", { name: "Clear imported draft files" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Clear imported files" })).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Clear imported files" })).toBeNull())
  expect(screen.getByLabelText("Imported frontend files").textContent).toBe("1 additional source file")
  const stage = screen.getByRole("button", { name: "Validate and stage source" }) as HTMLButtonElement
  await waitFor(() => expect(stage.disabled).toBe(false))
  await user.click(stage)
  await screen.findByText("Source candidate staged. Review the execution plan before deploying.")
  expect(posts()).toEqual([api + "/" + id + "/stage"])
})

it("requires a pinned missing-lock draft to resolve its npm lock before explicit staging", async () => {
  const { posts } = setup(true)
  const user = userEvent.setup()
  const alternative = await screen.findByRole("button", { name: "Use a different public repository" })
  expect(screen.queryByLabelText("Public GitHub repository")).toBeNull()
  await user.click(alternative)
  expect(screen.getByLabelText("Public GitHub repository")).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "Hide alternative repository" }))
  expect(screen.queryByLabelText("Public GitHub repository")).toBeNull()
  expect(posts()).toHaveLength(0)
  await user.click(await screen.findByRole("button", { name: "Load selected npm draft" }))
  await screen.findByText("Pinned GitHub draft loaded without a lockfile. Resolve npm lock in Dependencies & build before staging. No code executed.")
  expect((screen.getByRole("button", { name: "Validate and stage source" }) as HTMLButtonElement).disabled).toBe(true)
  expect(posts()).toEqual([api + "/github/preview"])
  await user.click(screen.getByRole("tab", { name: "Dependencies & build" }))
  expect((screen.getByRole("button", { name: "Install dependencies", exact: true }) as HTMLButtonElement).disabled).toBe(true)
  expect((screen.getByRole("button", { name: "Build", exact: true }) as HTMLButtonElement).disabled).toBe(true)
  await user.click(await screen.findByRole("button", { name: "Edit draft requirements" }))
  const dialog = screen.getByRole("dialog", { name: "Edit draft requirements" })
  expect(screen.getAllByRole("dialog").filter(element => element.getAttribute("data-slot") === "dialog-content")).toEqual([dialog])
  expect(within(dialog).getByText("Current lockfile: not recorded")).toBeTruthy()
  await user.click(within(dialog).getByRole("button", { name: "Resolve npm lock" }))
  await screen.findByText("npm lock resolved in the draft. Stage source before reviewing installation. No packages installed.")
  expect(within(dialog).getByText("Current lockfile: 3.0.1")).toBeTruthy()
  expect(posts()).toEqual([api + "/github/preview", api + "/" + id + "/resolve-lock"])
  await user.click(within(dialog).getByRole("button", { name: "Close", exact: true }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit draft requirements" })).toBeNull())
  await user.click(screen.getByRole("tab", { name: "Source" }))
  const stage = await screen.findByRole("button", { name: "Validate and stage source" }) as HTMLButtonElement
  await waitFor(() => expect(stage.disabled).toBe(false))
  await user.click(stage)
  await screen.findByText("Source candidate staged. Review the execution plan before deploying.")
  expect(posts()).toEqual([api + "/github/preview", api + "/" + id + "/resolve-lock", api + "/" + id + "/stage"])
})

it("refreshes the restored candidate without changing runtime and protects a dirty draft from reload", async () => {
  const { posts } = setup(false, true)
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "Edit source files" }))
  expect((await screen.findByLabelText("server.mjs") as HTMLTextAreaElement).value).toBe(serverSource)
  await user.click(within(screen.getByRole("dialog", { name: "Edit source files" })).getByRole("button", { name: "Close", exact: true }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit source files" })).toBeNull())
  await user.click(screen.getByRole("button", { name: "Restore previous candidate" }))
  await screen.findByText("Previous source candidate restored. No live process was changed.")
  await waitFor(() => expect((screen.getByRole("button", { name: "Edit source files" }) as HTMLButtonElement).disabled).toBe(false))
  await user.click(screen.getByRole("button", { name: "Edit source files" }))
  const editor = await screen.findByLabelText("server.mjs") as HTMLTextAreaElement
  expect(editor.value).toBe("// restored candidate")
  await user.clear(editor)
  await user.type(editor, "// unsaved draft")
  await user.click(within(screen.getByRole("dialog", { name: "Edit source files" })).getByRole("button", { name: "Close", exact: true }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit source files" })).toBeNull())
  await user.click(screen.getByRole("button", { name: "Load staged source" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Replace source draft" })).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Replace source draft" })).toBeNull())
  await user.click(screen.getByRole("button", { name: "Edit source files" }))
  expect((await screen.findByLabelText("server.mjs") as HTMLTextAreaElement).value).toBe("// unsaved draft")
  expect(posts()).toEqual([api + "/" + id + "/restore-candidate"])
})

it("preserves an unsaved draft on an unchanged GitHub update check but loads an explicitly selected matching revision", async () => {
  const { posts } = setup(true, true, true)
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "Edit source files" }))
  const editor = await screen.findByLabelText("server.mjs") as HTMLTextAreaElement
  await user.clear(editor)
  await user.type(editor, "// unsaved draft")
  await user.click(within(screen.getByRole("dialog", { name: "Edit source files" })).getByRole("button", { name: "Close", exact: true }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit source files" })).toBeNull())
  await user.type(screen.getByLabelText("Public GitHub repository"), selection.repository)
  await user.click(screen.getByRole("button", { name: "Check GitHub updates" }))
  await user.click(within(await screen.findByRole("dialog", { name: "Replace source draft" })).getByRole("button", { name: "Replace draft" }))
  await screen.findByText(/matches the current staged source. No update needed/)
  await waitFor(() => expect((screen.getByRole("button", { name: "Edit source files" }) as HTMLButtonElement).disabled).toBe(false))
  await user.click(screen.getByRole("button", { name: "Edit source files" }))
  expect((await screen.findByLabelText("server.mjs") as HTMLTextAreaElement).value).toBe("// unsaved draft")
  await user.click(within(screen.getByRole("dialog", { name: "Edit source files" })).getByRole("button", { name: "Close", exact: true }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Edit source files" })).toBeNull())
  const load = screen.getByRole("button", { name: "Load selected GitHub source" })
  await user.click(load)
  await user.click(within(await screen.findByRole("dialog", { name: "Replace source draft" })).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Replace source draft" })).toBeNull())
  expect(posts()).toEqual([api + "/github/preview"])
  await user.click(load)
  await user.click(within(await screen.findByRole("dialog", { name: "Replace source draft" })).getByRole("button", { name: "Replace draft" }))
  await screen.findByText("Selected GitHub source matches the current staged candidate. Verified source loaded into editor; no process changed.")
  await waitFor(() => expect((screen.getByRole("button", { name: "Edit source files" }) as HTMLButtonElement).disabled).toBe(false))
  expect((screen.getByRole("button", { name: "Validate and stage source" }) as HTMLButtonElement).disabled).toBe(true)
  await user.click(screen.getByRole("button", { name: "Edit source files" }))
  expect((await screen.findByLabelText("server.mjs") as HTMLTextAreaElement).value).toBe(serverSource)
  expect(posts()).toEqual([api + "/github/preview", api + "/github/preview"])
})
