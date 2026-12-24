import { createContext, useContext } from "react"

export type PanelAuthStatus =
  | { state: "configured"; entry: "remote"; authenticated: false; localControl: false; loginRequired: true; accessAllowed?: never }
  | { state: "configured"; entry: "remote"; authenticated: true; localControl: false; loginRequired: true; accessAllowed?: never; username: string }
  | { state: "unconfigured" | "invalid"; authenticated: false; localControl: boolean; loginRequired?: never; accessAllowed?: never }
  | { state: "configured"; authenticated: false; localControl: boolean; loginRequired?: never; accessAllowed?: never }
  | { state: "configured"; authenticated: true; localControl: boolean; username: string; loginRequired?: never; accessAllowed?: never }
  | { state: "configured"; authenticated: false; localControl: true; loginRequired: false; accessAllowed: true }

export function panelAccessAllowed(status: PanelAuthStatus | null | undefined) {
  return status?.authenticated === true ||
    (status?.state === "configured" && status.localControl === true && status.loginRequired === false && status.accessAllowed === true)
}

const endpoint = "/api/v1/panel-auth"

function parseStatus(value: unknown): PanelAuthStatus {
  if (!value || typeof value !== "object") throw new Error("Authentication status unavailable.")
  const data = value as Record<string, unknown>
  if (data.entry === "remote") {
    if (data.state !== "configured" || data.localControl !== false || data.loginRequired !== true ||
        data.accessAllowed !== undefined || typeof data.authenticated !== "boolean" ||
        (data.authenticated ? typeof data.username !== "string" || !/^[A-Za-z0-9._-]{1,64}$/.test(data.username) : data.username !== undefined)) {
      throw new Error("Authentication status unavailable.")
    }
    return data as PanelAuthStatus
  }
  if (data.entry !== undefined || !["unconfigured", "invalid", "configured"].includes(String(data.state)) ||
      typeof data.authenticated !== "boolean" || typeof data.localControl !== "boolean" ||
      ((data.loginRequired !== undefined || data.accessAllowed !== undefined) &&
        (data.state !== "configured" || data.authenticated !== false ||
          data.localControl !== true || data.loginRequired !== false || data.accessAllowed !== true)) ||
      (data.authenticated && (data.state !== "configured" || typeof data.username !== "string" ||
        !/^[A-Za-z0-9._-]{1,64}$/.test(data.username)))) {
    throw new Error("Authentication status unavailable.")
  }
  return data as PanelAuthStatus
}

export async function readPanelAuth(): Promise<PanelAuthStatus> {
  const response = await fetch(endpoint + "/status", {
    credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error("Authentication status unavailable.")
  return parseStatus(await response.json())
}

export async function panelAuthAction(action: "setup" | "login" | "logout" | "password", data: Record<string, string>) {
  const response = await fetch(endpoint + "/" + action, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "panel-auth" },
    body: JSON.stringify(data), signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    if (response.status === 429) throw new Error("Too many attempts. Try again shortly.")
    throw new Error(action === "login" ? "Sign-in refused." : "Account operation refused or unconfirmed.")
  }
  const status = parseStatus(await response.json())
  if (status.state !== "configured" || status.authenticated !== (action === "login" || action === "setup"))
    throw new Error("Account operation unconfirmed.")
}

export async function setPanelLoginRequired(required: boolean) {
  const response = await fetch(endpoint + "/login-required", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "panel-auth" },
    body: JSON.stringify({ required }), signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error("Login setting refused or unconfirmed.")
  const status = parseStatus(await response.json())
  if (status.state !== "configured" || status.authenticated ||
      panelAccessAllowed(status) !== !required) throw new Error("Login setting unconfirmed.")
}

export type PanelApprovalAction = "recover"

async function approvalRequest(path: "approval" | "activate", data: Record<string, string>) {
  const response = await fetch(endpoint + "/" + path, {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-PocketHost-Intent": "panel-auth" },
    body: JSON.stringify(data), signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error("Account operation refused or unconfirmed.")
  return response.json() as Promise<unknown>
}

export async function readPanelApproval(action: PanelApprovalAction, proof: string) {
  const value = await approvalRequest("approval", { action, proof })
  const data = value as { code?: unknown; approved?: unknown } | null
  if (!data || typeof data.code !== "string" || !/^[a-f0-9]{64}$/.test(data.code) || typeof data.approved !== "boolean")
    throw new Error("Approval status unavailable.")
  return { code: data.code, approved: data.approved }
}

export async function activatePanelAccount(action: PanelApprovalAction, proof: string, username: string, password: string) {
  const status = parseStatus(await approvalRequest("activate", { action, proof, username, password }))
  if (status.state !== "configured") throw new Error("Account operation unconfirmed.")
  return status
}

export type PanelAuthContextValue = {
  status: PanelAuthStatus
  refresh: () => Promise<PanelAuthStatus | null>
}

export const PanelAuthContext = createContext<PanelAuthContextValue | null>(null)
export function usePanelAuth() {
  return useContext(PanelAuthContext)
}
