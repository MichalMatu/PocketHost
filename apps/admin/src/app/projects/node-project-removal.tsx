import { Button } from "@/components/ui/button"
import { useActionConfirmation } from "@/components/action-confirmation"
import type { Project, RuntimeState } from "./node-project-client"

export function NodeProjectRemoval({ project, runtime, disabled, onRemove, standalone = false }: {
  project: Project; runtime: RuntimeState | null; disabled: boolean; onRemove: () => void; standalone?: boolean
}) {
  const stopped = runtime?.desired === "stopped" &&
    (runtime.state === "stopped" || runtime.state === "not-provisioned")
  const confirmation = useActionConfirmation(
    JSON.stringify([project.id, project.name, runtime]), !disabled && stopped,
  )
  return <section className={standalone ? "space-y-2" : "space-y-2 rounded-md border p-3"} aria-label="Archive Node project">
    <p className="text-sm text-muted-foreground">
      Archive this stopped project from Hosting. Source, data and logs are retained. Archived project files: File Manager → Home → PocketHost-NodeProjects-retired.
      {!stopped && (runtime?.state === "stopped" && runtime.desired === "running"
        ? " Confirm stopped state above first." : " Review runtime and stop the project first.")}
    </p>
    <Button variant="destructive" disabled={disabled || !stopped} onClick={async () => {
      if (await confirmation.confirm({
        title: "Archive Node project",
        description: "Archive " + project.name + "? Source, data and logs will be retained.",
        confirmLabel: "Archive",
        destructive: true,
      })) onRemove()
    }}>Archive project</Button>
    {confirmation.dialog}
  </section>
}

export function verifyNodeRemoval(result: Record<string, unknown>, id: string) {
  if (result.removed !== true || result.id !== id || result.filesRetained !== true)
    throw new Error("Unverified project removal")
}
