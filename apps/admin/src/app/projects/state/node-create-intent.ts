import type { Project } from "../node-project-client"

export const nodeCreateIntentKey = "pockethost.node.create-intent.v1"
export type NodeCreateIntent = { attempt: string; name: string; priorIds: string[] }
let memoryIntent: NodeCreateIntent | null = null
let memoryOnly = false

export function readNodeCreateIntent(): NodeCreateIntent | null {
  if (memoryOnly) return memoryIntent
  try {
    const raw = sessionStorage.getItem(nodeCreateIntentKey)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<NodeCreateIntent>
    if (typeof value.attempt !== "string" || typeof value.name !== "string" ||
        value.name.length < 2 || value.name.length > 60 || !Array.isArray(value.priorIds) ||
        !value.priorIds.every(id => typeof id === "string" && /^node-[a-f0-9]{32}$/.test(id))) return null
    return value as NodeCreateIntent
  } catch { return memoryIntent }
}

function persistNodeCreateIntent(intent: NodeCreateIntent | null) {
  memoryIntent = intent
  try {
    if (intent) sessionStorage.setItem(nodeCreateIntentKey, JSON.stringify(intent))
    else sessionStorage.removeItem(nodeCreateIntentKey)
    memoryOnly = false
  } catch { memoryOnly = true }
}

export function beginNodeCreateIntent(name: string, catalog: Project[]): NodeCreateIntent | null {
  if (readNodeCreateIntent()) return null
  const intent = { attempt: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2),
    name, priorIds: catalog.map(project => project.id) }
  persistNodeCreateIntent(intent)
  return intent
}

export function clearNodeCreateIntent(intent: NodeCreateIntent) {
  const current = readNodeCreateIntent()
  if (current && current.attempt !== intent.attempt) return false
  persistNodeCreateIntent(null)
  return true
}

export function matchesRecoveredNode(intent: NodeCreateIntent, project: Project) {
  return project.name === intent.name && !intent.priorIds.includes(project.id)
}
