/** Shared PocketHost Termux request contract for UI management panels. */
export const endpoint = "/api/v1/termux-admin"

export async function action<T>(payload: { action: string; name?: string; root?: string; path?: string; destination?: string; content?: string; base64?: string }): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
    credentials: "same-origin",
    body: JSON.stringify(payload),
  })
  if (!response.ok) {
    if (payload.action === "ssh-server" && response.status === 409) {
      const result = await response.json().catch(() => null) as { reason?: string } | null
      if (result?.reason === "port-in-use") throw new Error("SSH port already in use")
      if (result?.reason === "port-unverified") throw new Error("SSH port availability unverified")
      if (result?.reason === "listener-closed") throw new Error("SSH listener did not open")
    }
    if (payload.action === "service-create" && response.status === 409) {
      const result = await response.json().catch(() => null) as { reason?: string } | null
      const hints: Record<string, string> = {
        capacity: "Creation blocked: PocketHost worker capacity is full.",
        "name-in-use": "Creation blocked: service name is already in use.",
        "runtime-unavailable": "Creation blocked: required Termux runtime is unavailable.",
        "storage-unverified": "Creation blocked: worker storage identity is unverified.",
      }
      const hint = result?.reason ? hints[result.reason] : undefined
      if (hint) throw new Error(hint)
    }
    throw new Error("Operation refused; no success assumed.")
  }
  return await response.json() as T
}
export async function inspect<T>(mode: string, location = ""): Promise<T> {
  const request = mode === "files" ? endpoint + "?mode=files&path=" + encodeURIComponent(location) :
    mode === "search-packages" ? endpoint + "?mode=search-packages&query=" + encodeURIComponent(location) :
    (["python-source-review", "python-source-history", "node-source-review", "node-source-history"].includes(mode))
      ? endpoint + "?mode=" + mode + "&name=" + encodeURIComponent(location) :
    endpoint + "?mode=" + mode
  const response = await fetch(request, {
    method: "GET", credentials: "same-origin", cache: "no-store",
    // Runit inventory is an ownership gate: never leave controls behind a hung read.
    ...(mode === "services" ? { signal: AbortSignal.timeout(10_000) } : {}),
  })
  if (!response.ok) throw new Error("Inventory unavailable.")
  return await response.json() as T
}

type CommandResponse = { operation: string; result: { exit: number; output: string } }
export type PackageKind = "install" | "remove" | "upgrade" | "upgrade-all"
type StandardPlan = { missingStandard: string[]; selectedVersions: Record<string, string>; state: string }
export type HostingPlan = { missingPython: string[]; selectedVersions: Record<string, string>; state: string; missingBase: string[]; versionConflicts: string[]; standard: StandardPlan }

export async function requestPackage(kind: PackageKind | "refresh", preview: boolean, name?: string): Promise<CommandResponse> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
    credentials: "same-origin",
    body: JSON.stringify({
      action: preview ? "package-preview" : "package",
      name: kind,
      path: kind === "install" || kind === "remove" || kind === "upgrade" ? name : undefined,
    }),
  })
  if (!response.ok) {
    if (response.status === 409) {
      const detail = await response.json().catch(() => null) as { reason?: string } | null
      if (detail?.reason === "apt-download-not-found") throw new Error("Package download returned 404. Use Check updates, then preview again")
    }
    throw new Error("HTTP " + response.status)
  }
  const data = await response.json() as CommandResponse
  if (!data?.result || typeof data.result.exit !== "number" || typeof data.result.output !== "string")
    throw new Error("Invalid apt response")
  if (data.result.exit !== 0) throw new Error("apt exit " + data.result.exit)
  return data
}

export async function requestHosting(action: "hosting-preview" | "hosting-prepare", reviewed?: HostingPlan) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
    credentials: "same-origin",
    body: JSON.stringify({ action, ...(reviewed ? { content: JSON.stringify({
      missingPython: reviewed.missingPython, selectedVersions: reviewed.selectedVersions,
      standard: { missingStandard: reviewed.standard.missingStandard, selectedVersions: reviewed.standard.selectedVersions },
    }) } : {}) }),
  })
  if (!response.ok) throw new Error("Hosting preparation requires review")
  return response.json()
}
