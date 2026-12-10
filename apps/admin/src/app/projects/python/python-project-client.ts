import { z } from "zod"

const projectId = z.string().regex(/^python-[a-f0-9]{32}$/)
const releaseId = z.string().regex(/^r-[a-f0-9]{32}$/).nullable()
const identity = z.object({
  schema: z.literal(1),
  id: projectId,
  kind: z.literal("python"),
  name: z.string().min(2).max(60),
  createdAt: z.string().refine(value => Number.isFinite(Date.parse(value))),
  candidateRelease: releaseId,
})
const project = identity.extend({
  state: z.enum(["not-provisioned", "running", "stopped", "unknown"]),
  port: z.number().int().min(19400).max(19431).nullable(),
  activeRelease: releaseId,
  lastGoodRelease: releaseId,
  previousGoodRelease: releaseId,
}).refine(value => value.state === "running" || value.state === "stopped"
  ? value.port !== null && value.activeRelease !== null
  : value.state === "unknown"
    ? (value.port === null) === (value.activeRelease === null)
    : value.port === null && value.activeRelease === null)
const catalogSchema = z.object({
  projects: z.array(project).max(8).refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
  accessMode: z.enum(["trusted-lan", "protected"]),
})
const sessionSchema = z.object({
  configured: z.boolean(),
  authorized: z.boolean(),
  mode: z.enum(["trusted-lan", "protected"]),
})

export type PythonProject = z.infer<typeof project>
export type PythonCatalog = z.infer<typeof catalogSchema>
export class PythonRequestError extends Error {
  readonly status: number
  constructor(status: number) {
    super(status === 404 ? "Python Hosting is not enabled on this panel." :
      status === 403 ? "Owner access required." : status === 400 ? "Project input rejected." :
      "Python host operation could not be confirmed.")
    this.status = status
  }
}

const root = "/api/v1/python-projects"
async function request(route: string, token: string, body?: unknown) {
  const response = await fetch(root + route, {
    credentials: "same-origin", cache: "no-store",
    headers: {
      ...(token ? { "X-PocketHost-Node-Owner": token } : {}),
      ...(body === undefined ? {} : {
        "Content-Type": "application/json", "X-PocketHost-Intent": "owned-python-project",
      }),
    },
    ...(body === undefined ? { signal: AbortSignal.timeout(30_000) } :
      { method: "POST", body: JSON.stringify(body) }),
  })
  if (!response.ok) throw new PythonRequestError(response.status)
  return response.json() as Promise<unknown>
}

export async function readPythonCatalog(token = "") {
  return catalogSchema.parse(await request("/", token))
}

export async function readPythonOwner(token = "") {
  return sessionSchema.parse(await request("/owner-session", token))
}

export async function createPythonProject(name: string, token = "") {
  const created = z.object({ project: identity }).parse(await request("/", token, { name })).project
  const catalog = await readPythonCatalog(token)
  const observed = catalog.projects.find(row => row.id === created.id)
  if (!observed || observed.name !== created.name || observed.createdAt !== created.createdAt ||
      observed.candidateRelease !== created.candidateRelease)
    throw new Error("Python project creation not confirmed by catalog.")
  return { project: observed, catalog }
}
