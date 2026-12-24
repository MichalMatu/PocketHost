import { applyPythonDeployment, type PythonCatalog, type PythonDeploymentRelease, type PythonProject } from "./python-project-client"

export const pythonDeploymentSteps = ["Preparing dependencies and build", "Provisioning application", "Starting application"] as const
export type PythonDeploymentPhase = typeof pythonDeploymentSteps[number]

export async function deployInitialPythonApplication(
  project: PythonProject, detail: PythonDeploymentRelease, token: string, directories: string[],
  onPhase: (phase: PythonDeploymentPhase) => void, onVerified: (catalog: PythonCatalog) => void,
): Promise<void> {
  const release = project.candidateRelease
  if (!release || detail.id !== release || project.state !== "not-provisioned" ||
      project.activeRelease !== null || project.port !== null ||
      (detail.preparation !== "not-prepared" && detail.preparation !== "prepared"))
    throw new Error("Initial deployment is not eligible.")
  let current = project
  const verify = (catalog: PythonCatalog, state: "not-provisioned" | "stopped" | "running") => {
    const row = catalog.projects.find(item => item.id === project.id)
    if (!row || row.createdAt !== project.createdAt || row.name !== project.name ||
        row.candidateRelease !== release || row.state !== state ||
        (state === "not-provisioned" ? row.activeRelease !== null || row.port !== null :
          row.activeRelease !== release || row.port === null ||
          (current.port !== null && row.port !== current.port)))
      throw new Error("Initial deployment selection changed.")
    current = row
    onVerified(catalog)
  }
  if (detail.preparation === "not-prepared") {
    onPhase("Preparing dependencies and build")
    verify(await applyPythonDeployment(current, "prepare", token), "not-provisioned")
  }
  onPhase("Provisioning application")
  verify(await applyPythonDeployment(current, "provision", token, directories), "stopped")
  onPhase("Starting application")
  verify(await applyPythonDeployment(current, "start", token), "running")
}
