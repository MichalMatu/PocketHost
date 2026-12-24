import type { FileEntry } from "./file-copy"

export type Root = "home" | "prefix" | "shared"
export type Listing = { path: string; entries: FileEntry[]; truncated: boolean }
export const api = "/api/v1/termux-admin"
const headers = { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" }
export async function browse(root: Root, folder: string): Promise<Listing> {
  const response = await fetch(api + "?mode=browse-root&root=" + root + "&path=" + encodeURIComponent(folder),
    { cache: "no-store", credentials: "same-origin", signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error("Directory cannot be inspected")
  const data = await response.json() as Listing
  if (!data || data.path !== folder || typeof data.truncated !== "boolean" ||
    !Array.isArray(data.entries) || data.entries.length > 300 ||
    !data.entries.every(item => item && typeof item.name === "string" &&
      item.name.length > 0 && item.name !== "." && item.name !== ".." &&
      !item.name.includes("/") && !item.name.includes("\0") &&
      Number.isSafeInteger(item.bytes) && item.bytes >= 0 &&
      ["file", "directory", "link", "other"].includes(item.kind)) ||
    new Set(data.entries.map(item => item.name)).size !== data.entries.length)
    throw new Error("Invalid file listing")
  return data
}
export class FileDeleteRefused extends Error {
  readonly reason: "file-absent" | "directory-not-empty"

  constructor(reason: "file-absent" | "directory-not-empty") {
    super(reason)
    this.reason = reason
  }
}

export async function operate<T>(payload: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const response = await fetch(api, {
    method: "POST", headers, credentials: "same-origin", body: JSON.stringify({ action: "full-file", ...payload }), signal,
  })
  if (!response.ok) {
    if (response.status === 409 && (payload.name === "delete" || payload.name === "delete-tree")) {
      const failure = await response.json().catch(() => null)
      if (failure?.error === "operation-failed-or-refused" &&
          (failure.reason === "file-absent" || failure.reason === "directory-not-empty"))
        throw new FileDeleteRefused(failure.reason)
    }
    throw new Error("Filesystem operation refused")
  }
  return response.json() as Promise<T>
}

export async function exportSingleFile(root: Root, folder: string, name: string) {
  const path = [folder, name].filter(Boolean).join("/")
  if (root === "home" && folder === "PocketHost-Backups" &&
      /^node-(?:backup|migration)-[a-f0-9-]{36}-[a-f0-9]{64}\.tar$/.test(name)) {
    const link = document.createElement("a")
    link.href = api + "?mode=backup-download&path=" + encodeURIComponent(path)
    link.download = name
    link.click()
    return "Download requested for " + name
  }
  const result = await operate<{ name: string; base64: string }>({ name: "export", root, path }, AbortSignal.timeout(10_000))
  const binary = atob(result.base64)
  const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
  const link = document.createElement("a")
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }))
  try { link.href = url; link.download = result.name; link.click() }
  finally { URL.revokeObjectURL(url) }
  return "Exported " + result.name
}
