import type { z } from "zod"
import { Badge } from "@/components/ui/badge"
import type { projectAnalysisSchema } from "./github-project-analysis-schema"

const descriptions = {
  "npm-lockfile-required": "A compatible npm package-lock.json is required.",
  "pockethost-entrypoint-required": "A compatible server.mjs and start script are required.",
  "unsupported-project-type": "No supported project type was detected. Choose the folder that contains your app or website files.",
}
const types = { node: "Node.js", static: "Static website", python: "Python", unknown: "Unknown" }

export function GitHubProjectReview({ analysis, compact = false }: { analysis: z.infer<typeof projectAnalysisSchema>; compact?: boolean }) {
  const values = [
    ...(compact ? [] : [["Project type", types[analysis.type]]]),
    ...(analysis.type === "node" ? [
      ["Package manager", analysis.declaredManager ?? analysis.packageManager ?? "Not applicable"],
      ["Node.js requirement", analysis.nodeEngine ?? "Not declared"],
      ["Lockfiles", analysis.locks.join(", ") || "None"],
      ["Start script", analysis.start ?? "Not declared"],
      ["Build script", analysis.build ?? "Not declared"],
      ["Environment example", analysis.environmentExample ? "Present" : "Not detected"],
      ...(compact && !analysis.requirements.length ? [["Dependencies", "None"]] : []),
    ] : []),
  ].filter(([label, value]) => !compact || !["Not declared", "Not detected", "Not applicable"].includes(value) || label === "Project type")
  return <section aria-label="Project analysis" className="space-y-3 border-t pt-3 min-w-0">
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-semibold break-all">{compact ? "Review project" : "Project analysis"}{analysis.name ? ": " + analysis.name : ""}</h3>
      {compact && <><Badge variant="outline">{types[analysis.type]}</Badge>
        <Badge variant={analysis.blockers.length ? "outline" : "secondary"}>{analysis.blockers.length ? "Preparation required" : "Initial check passed"}</Badge></>}
    </div>
    {compact && analysis.type === "node" && !analysis.blockers.length && <p className="text-sm text-muted-foreground">
      Source and startup checks still need to pass before this application can run.
    </p>}
    <dl className={compact ? "grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4" : "grid gap-2 text-sm sm:grid-cols-2"}>
      {values.map(([label, value]) => <div key={label} className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className="break-all">{value}</dd>
      </div>)}
    </dl>
    {!compact && <p className="text-sm font-medium">{analysis.type === "static" ? "Static website files detected" : analysis.blockers.length ? "Preparation required" : "Initial source markers match"}</p>}
    {analysis.blockers.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm">
      {analysis.blockers.map(code => <li key={code}>{descriptions[code]}</li>)}
    </ul>}
    {analysis.type === "node" && (!compact || analysis.requirements.length > 0) && <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-medium">Declared dependencies ({analysis.requirements.length})</summary>
      {analysis.requirements.length ? <ul className="divide-y">
        {analysis.requirements.map(item => <li key={item.kind + ":" + item.name} className="grid gap-1 py-2 text-sm sm:grid-cols-2">
          <span className="min-w-0 break-all">{item.name}</span>
          <span className="min-w-0 break-all text-muted-foreground">{item.version} · {item.kind}</span>
        </li>)}
      </ul> : <p className="pt-2 text-sm text-muted-foreground">No dependencies declared.</p>}
    </details>}
    {(!compact || analysis.type !== "node" || analysis.blockers.length > 0) && <p className="text-sm text-muted-foreground">Reviewing these files does not create or start a project.</p>}
  </section>
}
