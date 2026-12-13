import { useSyncExternalStore } from "react"

export type HostingAccessMode = "protected" | "trusted-lan"
export type HostingSecurity = {
  mode: HostingAccessMode; selectedMode: HostingAccessMode | "invalid"
  policyValid: boolean; configured: boolean; authorized: boolean
  nodeEnabled: boolean; pythonEnabled: boolean; localControl: boolean; restartRequired: boolean
}
const endpoint = "/api/v1/termux-admin"
const mode = (value: unknown): value is HostingAccessMode => value === "protected" || value === "trusted-lan"

function parseStatus(value: unknown): HostingSecurity {
  if (!value || typeof value !== "object") throw new Error("Hosting security unavailable")
  const data = value as Record<string, unknown>
  if (!mode(data.mode) || (!mode(data.selectedMode) && data.selectedMode !== "invalid") ||
      !["policyValid", "configured", "authorized", "nodeEnabled", "pythonEnabled", "localControl", "restartRequired"]
        .every(key => typeof data[key] === "boolean")) throw new Error("Invalid hosting security status")
  return data as HostingSecurity
}

// One browser-tab memory session. Never use persistent storage or put a token
// into a route. The host still verifies every protected operation independently.
let verifiedToken = ""
let generation = 0
const listeners = new Set<() => void>()
function publish(token: string) {
  if (verifiedToken === token) return
  verifiedToken = token
  listeners.forEach(listener => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const getHostingOwnerToken = () => verifiedToken
export function useHostingOwnerToken() {
  return useSyncExternalStore(subscribe, getHostingOwnerToken, () => "")
}
export function lockHostingOwner() {
  generation++
  publish("")
}
export async function readHostingSecurity(token = getHostingOwnerToken()): Promise<HostingSecurity> {
  const response = await fetch(endpoint + "?mode=hosting-security", {
    credentials: "same-origin", cache: "no-store",
    headers: token ? { "X-PocketHost-Node-Owner": token } : {},
  })
  if (!response.ok) throw new Error("Hosting security unavailable")
  return parseStatus(await response.json())
}
export async function unlockHostingOwner(token: string): Promise<HostingSecurity> {
  const attempt = ++generation
  publish("")
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) throw new Error("Invalid owner token.")
  const status = await readHostingSecurity(token)
  if (attempt !== generation) throw new Error("Owner session changed.")
  if (status.mode !== "protected" || !status.policyValid || !status.configured || !status.authorized)
    throw new Error(status.configured ? "Invalid owner token." : "Owner token is not configured on the host.")
  publish(token)
  return status
}
export async function refreshHostingSecurity(): Promise<HostingSecurity> {
  const before = generation
  const token = getHostingOwnerToken()
  const status = await readHostingSecurity(token)
  if (before === generation && token && (!status.authorized || status.mode !== "protected" || !status.policyValid))
    lockHostingOwner()
  return status
}
export async function selectHostingPolicy(expected: HostingAccessMode, next: HostingAccessMode): Promise<HostingSecurity> {
  const response = await fetch(endpoint, {
    method: "POST", credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "termux-admin" },
    body: JSON.stringify({ action: "hosting-security-policy", path: expected, name: next }),
  })
  if (!response.ok) throw new Error("Hosting policy selection unconfirmed. Refresh before retrying.")
  const status = parseStatus(await response.json())
  if (status.selectedMode !== next || !status.policyValid)
    throw new Error("Hosting policy selection unconfirmed. Refresh before retrying.")
  return status
}
