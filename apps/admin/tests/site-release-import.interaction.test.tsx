import { afterEach, expect, it, vi } from "vitest"
import { act, cleanup, render, renderHook, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { useSiteReleaseImport } from "@/app/sites/use-site-release-import"
import { SiteReleaseImportCard } from "@/app/sites/site-release-import-card"

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

const site = {
  id: "site-" + "a".repeat(32),
  name: "Test static site",
  state: "stopped",
  activeRelease: "r-" + "b".repeat(32),
} as FleetSite

it("rejects an oversized update folder before any release mutation", () => {
  const execute = vi.fn(async () => {})
  const setError = vi.fn()
  const setMessage = vi.fn()
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true, execute, setError, setMessage,
  }))
  const filesToImport = [new File([new Uint8Array(2 * 1024 * 1024 + 1)], "large.html")]
  act(() => { hook.result.current.folder(filesToImport) })
  expect(execute).not.toHaveBeenCalled()
  expect(setError).toHaveBeenCalledWith("Folder exceeds 100 files, 2 MiB per file or 8 MiB total.")
  expect(setMessage).toHaveBeenCalledWith(null)
})

it.each([
  { label: "missing index.html", files: [new File(["assets"], "main.css")] },
  { label: "empty index.html", files: [new File([], "index.html")] },
])("rejects $label before confirming or publishing folder changes", ({ files }) => {
  const execute = vi.fn(async () => {})
  const confirm = vi.fn(async () => true)
  const setError = vi.fn()
  const hook = renderHook(() => useSiteReleaseImport({
    confirm,
    site, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true,
    execute, setError, setMessage: vi.fn(),
  }))
  const filesToImport = files
  act(() => { hook.result.current.folder(filesToImport) })
  expect(setError).toHaveBeenCalledWith(
    "Folder needs a nonempty index.html at the root or inside one top-level folder.",
  )
  expect(confirm).not.toHaveBeenCalled()
  expect(execute).not.toHaveBeenCalled()
})

it.each(["root", "wrapped"] as const)(
  "rejects hidden %s folder sidecars before confirming a new release",
  scope => {
    const homepage = new File(["<h1>Site</h1>"], "index.html")
    const sidecar = new File(["metadata"], ".DS_Store")
    if (scope === "wrapped") {
      Object.defineProperty(homepage, "webkitRelativePath", { value: "homepage/index.html" })
      Object.defineProperty(sidecar, "webkitRelativePath", { value: "homepage/.DS_Store" })
    }
    const confirm = vi.fn(async () => true)
    const execute = vi.fn(async () => {})
    const setError = vi.fn()
    const hook = renderHook(() => useSiteReleaseImport({
    confirm,
      site, busy: false, outcomeUnknown: false,
      html: "<h1>Site</h1>", editorReady: true,
      execute, setError, setMessage: vi.fn(),
    }))
    const filesToImport = [homepage, sidecar]
    act(() => { hook.result.current.folder(filesToImport) })
    expect(setError).toHaveBeenCalledWith(
      "Folder contains hidden files (such as .DS_Store). Remove them before importing.",
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  },
)

it.each(["root", "wrapped"] as const)(
  "rejects case-insensitive duplicate %s folder paths before confirming publication",
  scope => {
    const first = new File(["<h1>Page</h1>"], "index.html")
    const duplicate = new File(["<h1>Duplicate</h1>"], "INDEX.HTML")
    if (scope === "wrapped") {
      Object.defineProperty(first, "webkitRelativePath", { value: "homepage/index.html" })
      Object.defineProperty(duplicate, "webkitRelativePath", { value: "homepage/INDEX.HTML" })
    }
    const execute = vi.fn(async () => {})
    const confirm = vi.fn(async () => true)
    const setError = vi.fn()
    const hook = renderHook(() => useSiteReleaseImport({
    confirm,
      site, busy: false, outcomeUnknown: false,
      html: "<h1>Hello</h1>", editorReady: true,
      execute, setError, setMessage: vi.fn(),
    }))
    const filesToImport = [first, duplicate]
    act(() => { hook.result.current.folder(filesToImport) })
    expect(setError).toHaveBeenCalledWith(
      "Folder contains duplicate file paths. Rename files that differ only by case.",
    )
    expect(confirm).not.toHaveBeenCalled()
    expect(execute).not.toHaveBeenCalled()
  },
)

it("accepts a directory picker selection with one shared parent folder", () => {
  const html = new File(["<h1>Page</h1>"], "index.html")
  const css = new File(["body {}"], "main.css")
  Object.defineProperty(html, "webkitRelativePath", { value: "homepage/index.html" })
  Object.defineProperty(css, "webkitRelativePath", { value: "homepage/main.css" })
  const execute = vi.fn(async () => {})
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site: { ...site, activeRelease: null }, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true,
    execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  act(() => { hook.result.current.folder([html, css]) })
  expect(execute).toHaveBeenCalledTimes(1)
})

it("requires nonempty host readback for a published folder release", async () => {
  const execute = vi.fn(async (...args: unknown[]) => { void args })
  const confirm = vi.fn(async () => true)
  const hook = renderHook(() => useSiteReleaseImport({
    confirm,
    site, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true,
    execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  const file = new File(["<h1>Page</h1>"], "index.html")
  await act(async () => { await hook.result.current.folder([file]) })
  expect(confirm).toHaveBeenCalledTimes(1)
  expect(execute).toHaveBeenCalledTimes(1)
  const [, message, mutation, expected] = execute.mock.calls[0]
  expect(message).toBe("Folder was published as a new immutable release.")
  expect(mutation).toBe(true)
  const matches = expected as (observed: FleetSite) => boolean
  const next = "r-" + "c".repeat(32)
  expect(matches({ ...site, activeRelease: next, fileCount: 1, bytes: file.size }))
    .toBe(true)
  expect(matches({ ...site, activeRelease: next, fileCount: 0, bytes: 0 }))
    .toBe(false)
  expect(matches({ ...site, activeRelease: next, fileCount: 1, bytes: 0 }))
    .toBe(false)
  expect(matches({ ...site, activeRelease: site.activeRelease, fileCount: 1, bytes: file.size }))
    .toBe(false)
})

it("cancels a replacement ZIP before any write", async () => {
  const confirm = vi.fn(async () => false)
  const execute = vi.fn(async () => {})
  const hook = renderHook(() => useSiteReleaseImport({
    confirm,
    site, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true, execute,
    setError: vi.fn(), setMessage: vi.fn(),
  }))
  const filesToImport = [new File(["zip data"], "updated.zip", { type: "application/zip" })]
  await act(async () => { await hook.result.current.zip(filesToImport[0]) })
  expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ description: "Deploy a new release of Test static site? The previous version will remain available for rollback." }))
  expect(execute).not.toHaveBeenCalled()
})

it.each(["ZIP", "folder"] as const)(
  "clears stale feedback after selecting a valid %s then canceling publication",
  async kind => {
    const confirm = vi.fn(async () => false)
    const execute = vi.fn(async () => {})
    const setError = vi.fn()
    const setMessage = vi.fn()
    const hook = renderHook(() => useSiteReleaseImport({
    confirm,
      site, busy: false, outcomeUnknown: false,
      html: "<h1>Hello</h1>", editorReady: true, execute, setError, setMessage,
    }))
    await act(async () => {
      if (kind === "ZIP") {
        await hook.result.current.zip(new File(["invalid"], "wrong.txt"))
        await hook.result.current.zip(new File(["zip bytes"], "updated.zip"))
      } else {
        await hook.result.current.folder([
          new File([new Uint8Array(2 * 1024 * 1024 + 1)], "too-large.html"),
        ])
        await hook.result.current.folder([new File(["hello"], "index.html")])
      }
    })
    expect(setError.mock.calls.some(([value]) => typeof value === "string")).toBe(true)
    expect(setError).toHaveBeenLastCalledWith(null)
    expect(setMessage).toHaveBeenLastCalledWith(null)
    expect(confirm).toHaveBeenCalledTimes(1)
    expect(execute).not.toHaveBeenCalled()
  },
)

it("preserves first ZIP update readback requirements without starting any host action", () => {
  const execute = vi.fn(async (...args: unknown[]) => { void args })
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site: { ...site, activeRelease: null }, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true,
    execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  act(() => {
    hook.result.current.zip(new File(["zip payload"], "first.zip"))
  })
  expect(execute).toHaveBeenCalledTimes(1)
  const [, success, mutation, matches] = execute.mock.calls[0]
  expect(success).toBe("ZIP was published as a new immutable release.")
  expect(mutation).toBe(true)
  const expected = matches as (observed: FleetSite) => boolean
  expect(expected({ ...site, activeRelease: "r-" + "c".repeat(32), fileCount: 1, bytes: 11 }))
    .toBe(true)
  expect(expected({ ...site, activeRelease: null, fileCount: 0, bytes: 0 }))
    .toBe(false)
})

it.each([
  { name: "unverified editor", editorReady: false, busy: false, outcomeUnknown: false },
  { name: "busy operation", editorReady: true, busy: true, outcomeUnknown: false },
  { name: "unconfirmed prior write", editorReady: true, busy: false, outcomeUnknown: true },
])("does not publish HTML when $name blocks the action", scenario => {
  const execute = vi.fn(async () => {})
  const confirm = vi.fn(async () => true)
  const hook = renderHook(() => useSiteReleaseImport({
    confirm,
    site: { ...site, fileCount: 1 }, html: "<h1>Updated</h1>",
    ...scenario, execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  act(() => { hook.result.current.publishHtml() })
  expect(execute).not.toHaveBeenCalled()
  expect(confirm).not.toHaveBeenCalled()
})

it("rejects oversized multibyte HTML without scheduling a release", () => {
  const execute = vi.fn(async () => {})
  const setError = vi.fn()
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site: { ...site, fileCount: 1 }, busy: false, outcomeUnknown: false,
    html: "🦊".repeat(9000), editorReady: true, execute,
    setError, setMessage: vi.fn(),
  }))
  act(() => { hook.result.current.publishHtml() })
  expect(setError).toHaveBeenCalledWith(
    "HTML is larger than 32 KiB. Use Upload folder or ZIP instead.",
  )
  expect(execute).not.toHaveBeenCalled()
})

it("keeps HTML publication canceled while clearing obsolete feedback", () => {
  const confirm = vi.fn(async () => false)
  const execute = vi.fn(async () => {})
  const setError = vi.fn()
  const setMessage = vi.fn()
  const hook = renderHook(() => useSiteReleaseImport({
    confirm,
    site: { ...site, fileCount: 1 }, busy: false, outcomeUnknown: false,
    html: "<h1>Updated</h1>", editorReady: true, execute,
    setError, setMessage,
  }))
  act(() => { hook.result.current.publishHtml() })
  expect(setError).toHaveBeenCalledWith(null)
  expect(setMessage).toHaveBeenCalledWith(null)
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({ description: "Activate a new index.html release of Test static site?" }),
  )
  expect(execute).not.toHaveBeenCalled()
})

it("keeps HTML first-release readback conditions without starting a service", () => {
  const execute = vi.fn(async (...args: unknown[]) => { void args })
  const initial = { ...site, activeRelease: null, fileCount: 0 }
  const html = "<h1>Initial page</h1>"
  const byteCount = new TextEncoder().encode(html).length
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site: initial, busy: false, outcomeUnknown: false,
    html, editorReady: true,
    execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  act(() => { hook.result.current.publishHtml() })
  expect(execute).toHaveBeenCalledTimes(1)
  const [, message, mutation, expected] = execute.mock.calls[0]
  expect(message).toBe(
    "HTML deployed as a new release. Press Start if the site is stopped.",
  )
  expect(mutation).toBe(true)
  const matches = expected as (observed: FleetSite) => boolean
  const release = "r-" + "c".repeat(32)
  expect(matches({ ...initial, activeRelease: release, fileCount: 1, bytes: byteCount }))
    .toBe(true)
  expect(matches({ ...initial, activeRelease: null, fileCount: 0, bytes: 0 })).toBe(false)
  expect(matches({ ...initial, activeRelease: release, fileCount: 2, bytes: byteCount }))
    .toBe(false)
  expect(matches({ ...initial, activeRelease: release, fileCount: 1, bytes: 0 }))
    .toBe(false)
  expect(matches({ ...initial, activeRelease: release, fileCount: 1, bytes: byteCount - 1 }))
    .toBe(false)
  expect(matches({ ...initial, activeRelease: release, fileCount: 1, bytes: byteCount + 1 }))
    .toBe(false)
})

it("requires the exact UTF-8 byte length when publishing multibyte HTML", () => {
  const execute = vi.fn(async (...args: unknown[]) => { void args })
  const html = "<h1>🦊</h1>"
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site: { ...site, activeRelease: null, fileCount: 0 },
    busy: false, outcomeUnknown: false, html, editorReady: true,
    execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  act(() => { hook.result.current.publishHtml() })
  expect(execute).toHaveBeenCalledTimes(1)
  const expected = execute.mock.calls[0][3] as (observed: FleetSite) => boolean
  const release = "r-" + "c".repeat(32)
  const total = new TextEncoder().encode(html).length
  expect(total).toBeGreaterThan(html.length)
  expect(expected({ ...site, activeRelease: release, fileCount: 1, bytes: total })).toBe(true)
  expect(expected({ ...site, activeRelease: release, fileCount: 1, bytes: html.length })).toBe(false)
})

it("does not import from a site with unverified process identity", () => {
  const execute = vi.fn(async () => {})
  const hook = renderHook(() => useSiteReleaseImport({
    confirm: vi.fn(async () => true),
    site: { ...site, state: "unknown" }, busy: false, outcomeUnknown: false,
    html: "<h1>Hello</h1>", editorReady: true,
    execute, setError: vi.fn(), setMessage: vi.fn(),
  }))
  act(() => {
    hook.result.current.folder([new File(["<h1>Hello</h1>"], "index.html")])
    hook.result.current.zip(new File(["zip"], "index.zip"))
  })
  expect(execute).not.toHaveBeenCalled()
})

it("validates and clears the real folder picker before an explicit release action", async () => {
  const user = userEvent.setup()
  const onFolder = vi.fn()
  const onZip = vi.fn()
  render(<SiteReleaseImportCard siteId={site.id} disabled={false} hasRelease={true} onFolder={onFolder} onZip={onZip} github={null} />)
  await user.click(screen.getByRole("combobox"))
  await user.click(screen.getByRole("option", { name: "Upload folder" }))
  const input = screen.getByLabelText("Upload folder") as HTMLInputElement
  const invalid = new File(["metadata"], ".DS_Store")
  await user.upload(input, [new File(["<h1>Page</h1>"], "index.html"), invalid])
  expect(input.value).toBe("")
  expect(screen.getByRole("alert").textContent).toContain("Folder contains hidden files")
  expect(screen.queryByRole("button", { name: "Deploy release" })).toBeNull()
  expect(onFolder).not.toHaveBeenCalled()
  const valid = new File(["<h1>Page</h1>"], "index.html")
  await user.upload(input, [valid])
  expect(input.value).toBe("")
  expect(screen.queryByRole("alert")).toBeNull()
  expect(onFolder).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Clear selection" }))
  expect(screen.queryByRole("button", { name: "Deploy release" })).toBeNull()
  await user.upload(input, [valid])
  await user.click(screen.getByRole("button", { name: "Deploy release" }))
  expect(onFolder).toHaveBeenCalledTimes(1)
  expect(onFolder).toHaveBeenCalledWith([valid])
  expect(onZip).not.toHaveBeenCalled()
})

it("clears the ZIP picker and refuses an invalid ZIP before deployment", async () => {
  const user = userEvent.setup()
  const onZip = vi.fn()
  render(<SiteReleaseImportCard siteId={site.id} disabled={false} hasRelease={true} onFolder={vi.fn()} onZip={onZip} github={null} />)
  await user.click(screen.getByRole("combobox"))
  await user.click(screen.getByRole("option", { name: "Upload ZIP" }))
  const input = screen.getByLabelText("ZIP file") as HTMLInputElement
  await user.upload(input, new File(["not a zip"], "broken.zip", { type: "application/zip" }))
  expect(input.value).toBe("")
  await screen.findByRole("alert")
  expect(screen.queryByRole("button", { name: "Deploy release" })).toBeNull()
  expect(onZip).not.toHaveBeenCalled()
})
