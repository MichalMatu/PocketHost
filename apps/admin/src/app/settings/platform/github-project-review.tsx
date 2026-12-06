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

const descriptions = {
  "npm-lockfile-required": "A compatible npm package-lock.json is required.",
  "pockethost-entrypoint-required": "A compatible server.mjs and start script are required.",
  "unsupported-project-type": "This project type is not supported by the current import workflow.",
}
const types = { node: "Node.js", static: "Static website", python: "Python", unknown: "Unknown" }

export function GitHubProjectReview({ analysis }: { analysis: z.infer<typeof projectAnalysisSchema> }) {
  const values = [
    ["Project type", types[analysis.type]],
    ["Package manager", analysis.declaredManager ?? analysis.packageManager ?? "Not applicable"],
    ["Node.js requirement", analysis.nodeEngine ?? "Not declared"],
    ["Lockfiles", analysis.locks.join(", ") || "None"],
    ["Start script", analysis.start ?? "Not declared"],
    ["Build script", analysis.build ?? "Not declared"],
    ["Environment example", analysis.environmentExample ? "Present" : "Not detected"],
  ]
  return <section aria-label="Project analysis" className="space-y-3 border-t pt-3 min-w-0">
    <h3 className="font-semibold">Project analysis{analysis.name ? ": " + analysis.name : ""}</h3>
    <dl className="grid gap-2 text-sm sm:grid-cols-2">
      {values.map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="break-all">{value}</dd>
      </div>)}
    </dl>
    <p className="text-sm font-medium">{analysis.blockers.length ? "Preparation required" : "Initial source markers match"}</p>
    {analysis.blockers.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">
      {analysis.blockers.map(code => <li key={code}>{descriptions[code]}</li>)}
    </ul>}
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Declared dependencies ({analysis.requirements.length})</summary>
      {analysis.requirements.length ? <ul className="divide-y">
        {analysis.requirements.map(item => <li key={item.kind + ":" + item.name} className="grid gap-1 py-2 text-sm sm:grid-cols-2">
          <span className="min-w-0 break-all">{item.name}</span>
          <span className="min-w-0 break-all text-muted-foreground">{item.version} · {item.kind}</span>
        </li>)}
      </ul> : <p className="pt-2 text-sm text-muted-foreground">No dependencies declared.</p>}
    </details>
    <p className="text-sm text-muted-foreground">Analysis only. No project created, source staged, dependency installed or code executed. Import and execution require separate review.</p>
  </section>
}
