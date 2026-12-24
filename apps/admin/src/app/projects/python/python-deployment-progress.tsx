import { pythonDeploymentSteps, type PythonDeploymentPhase } from "./python-initial-deployment"

export function PythonDeploymentProgress({ phase, failed }: { phase: PythonDeploymentPhase; failed: boolean }) {
  const active = pythonDeploymentSteps.indexOf(phase)
  return <section aria-label="Deployment progress" className="space-y-2 rounded-md border p-3">
    <h3 className="font-semibold">Deployment progress</h3>
    <ol className="space-y-1">
      {pythonDeploymentSteps.map((step, index) => <li key={step} className={index === active ? "text-sm font-medium" : "text-sm text-muted-foreground"}
        aria-current={index === active ? "step" : undefined}>
        {index + 1}. {step} · {index < active ? "Done" : index > active ? "Waiting" : failed ? "Not confirmed" : "In progress"}
      </li>)}
    </ol>
    <p role={failed ? "alert" : "status"} className="text-sm text-muted-foreground">
      {failed ? "Refresh and open Logs before retrying." : phase + "…"}
    </p>
  </section>
}
