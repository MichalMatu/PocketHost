import { z } from "zod"

const requirement = z.object({
  name: z.string().min(1).max(214), version: z.string().min(1).max(512),
  kind: z.enum(["runtime", "development"]),
}).strict()

export const projectAnalysisSchema = z.object({
  type: z.enum(["node", "static", "python", "unknown"]),
  name: z.string().max(214).nullable(),
  packageManager: z.string().max(128).nullable(),
  declaredManager: z.string().max(128).nullable(),
  locks: z.array(z.string()).max(3),
  nodeEngine: z.string().max(256).nullable(),
  start: z.string().max(1024).nullable(),
  build: z.string().max(1024).nullable(),
  requirements: z.array(requirement).max(500),
  environmentExample: z.boolean(),
  blockers: z.array(z.enum(["npm-lockfile-required", "pockethost-entrypoint-required", "unsupported-project-type"])).max(3),
}).strict()
