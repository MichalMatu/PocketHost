import { z } from "zod"

const recoverySchema = z.object({
  desired: z.enum(["running", "stopped"]),
  restoreOnBoot: z.boolean(),
  restartOnCrash: z.boolean(),
  revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  attempts: z.number().int().min(0).max(10),
  pending: z.boolean(),
  lastAttemptAtMs: z.number().int().nonnegative().nullable(),
}).strict()
const receipt = z.object({ recovery: recoverySchema.nullable() }).strict()
export type RecoverySettings = z.infer<typeof recoverySchema>
export type RecoveryKind = "static" | "node" | "python"
export type RecoveryChange = Pick<RecoverySettings, "restoreOnBoot" | "restartOnCrash"> & { expectedRevision: number }

const roots = {
  static: ["/api/v1/sites", "owned-sites", "site"],
  node: ["/api/v1/node-projects", "owned-node-project", "node"],
  python: ["/api/v1/python-projects", "owned-python-project", "python"],
} as const

export async function readRecoverySettings(kind: RecoveryKind, id: string, token: string,
  change?: RecoveryChange, signal?: AbortSignal): Promise<RecoverySettings | null> {
  const [root, intent, prefix] = roots[kind]
  if (!new RegExp("^" + prefix + "-[a-f0-9]{32}$").test(id)) throw new Error("Invalid project")
  const response = await fetch(root + "/" + id + "/recovery-settings", {
    credentials: "same-origin", cache: "no-store",
    headers: {
      ...(token ? { "X-PocketHost-Node-Owner": token } : {}),
      ...(change ? { "Content-Type": "application/json", "X-PocketHost-Intent": intent } : {}),
    },
    ...(change ? { method: "POST", body: JSON.stringify(change) } : {
      signal: signal ?? AbortSignal.timeout(30_000),
    }),
  })
  if (!response.ok) throw new Error("Recovery settings unavailable")
  return receipt.parse(await response.json()).recovery
}

export async function saveRecoverySettings(kind: RecoveryKind, id: string, token: string,
  current: RecoverySettings, options: Pick<RecoverySettings, "restoreOnBoot" | "restartOnCrash">) {
  const changed = await readRecoverySettings(kind, id, token, {
    expectedRevision: current.revision, ...options,
  })
  if (!changed || changed.revision !== current.revision + 1 ||
      changed.restoreOnBoot !== options.restoreOnBoot || changed.restartOnCrash !== options.restartOnCrash ||
      changed.desired !== current.desired || changed.pending !== current.pending ||
      changed.attempts !== current.attempts || changed.lastAttemptAtMs !== current.lastAttemptAtMs)
    throw new Error("Recovery settings receipt unverified")
  const observed = await readRecoverySettings(kind, id, token)
  if (!observed || JSON.stringify(observed) !== JSON.stringify(changed))
    throw new Error("Recovery settings readback changed")
  return observed
}
