import { afterEach, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { PythonStageForm } from "@/app/projects/python/python-stage-form"
import type { PythonProject, PythonSourcePreview } from "@/app/projects/python/python-project-client"

const project: PythonProject = {
  schema: 1, id: "python-" + "a".repeat(32), kind: "python", name: "Fixture",
  createdAt: "2026-12-10T00:00:00Z", candidateRelease: null, activeRelease: null,
  lastGoodRelease: null, previousGoodRelease: null, state: "not-provisioned", port: null, metrics: null,
}
const preview: PythonSourcePreview = {
  repository: "fixture/python", commit: "a".repeat(40), directory: "",
  paths: ["server.py", "requirements.txt", "other.txt"], bytes: 42,
  plan: { entrypoints: ["server.py"], entrypoint: "server.py", requirementsFiles: ["requirements.txt"],
    requirementsFile: "requirements.txt", frontend: null, issues: [] },
  frontendBuild: null, frontendCommands: null, httpSuggestions: null,
  guestPackageSuggestions: ["libxcb1", "libgl1", "libglib2.0-0"],
}
afterEach(() => vi.unstubAllGlobals())

it.each([false, true])("shows qualified guest hints and clears only unedited hints on requirements change (%s)", async edited => {
  const fetcher = vi.fn(async (_url: string, options?: RequestInit) => {
    expect(JSON.parse(String(options?.body)).runtime.guestPackages).toEqual(edited ? ["libcustom"] : [])
    return { ok: false, status: 409 }
  })
  vi.stubGlobal("fetch", fetcher)
  render(<PythonStageForm project={project} preview={preview} token="" enabled onStaged={vi.fn()} onBusy={vi.fn()} />)
  expect(screen.queryByRole("textbox", { name: /Guest packages/ })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Advanced settings" }))
  const guest = screen.getByRole("textbox", { name: /Guest packages/ }) as HTMLTextAreaElement
  expect(guest.value).toBe("libxcb1\nlibgl1\nlibglib2.0-0")
  expect(fetcher).not.toHaveBeenCalled()
  if (edited) fireEvent.change(guest, { target: { value: "libcustom" } })
  fireEvent.change(screen.getByRole("textbox", { name: "Requirements file (optional)" }), { target: { value: "other.txt" } })
  expect(guest.value).toBe(edited ? "libcustom" : "")
  fireEvent.click(screen.getByRole("button", { name: "Save configuration & continue" }))
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1))
})
