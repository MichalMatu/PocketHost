import { hostingProcessLabel } from "@/app/hosting/hosting-status"
import { HostingCatalogLinks, useHostingCatalogAccess } from "@/app/hosting/hosting-catalog-access"
import { HostingProjectRow } from "@/components/hosting-project-row"
import { InventoryList } from "@/components/inventory-card"
import type { Project } from "./node-project-client"

type ProjectChoice = Pick<Project, "id" | "name"> & Partial<Pick<Project, "candidateRelease">>

type Props = {
  projects: ProjectChoice[]
  selectedId: string
  busy: boolean
  token?: string
  observeRuntime?: boolean
  embedded?: boolean
  onSelect: (project: ProjectChoice) => void
  projectPath?: (id: string) => string
}

/** Presentation only; the parent retains project selection and API effects. */
export function NodeProjectPicker({ projects, selectedId, busy, onSelect, embedded, projectPath, token = "", observeRuntime = false }: Props) {
  const links = useHostingCatalogAccess("node", projects, token, observeRuntime)
  return <section aria-label="Owned projects" className={embedded ? "divide-y" : "divide-y rounded-lg border"}>
      {projects.length === 0
        ? <p className={embedded ? "text-muted-foreground text-sm" : "p-4 text-muted-foreground text-sm"}>No Node projects yet.</p>
        : <InventoryList>{projects.map(project =>
          <li key={project.id}>
            <HostingProjectRow name={project.name} status={hostingProcessLabel(links.get(project.id)?.state)}
              statusVariant={links.get(project.id)?.state === "running" ? "secondary" : "outline"}
              {...(projectPath && !busy ? { to: projectPath(project.id) } : {
                selected: selectedId === project.id, disabled: busy, onSelect: () => onSelect(project),
              })}
              accessory={<HostingCatalogLinks name={project.name} access={links.get(project.id)}
                publishingPath={projectPath && !busy ? projectPath(project.id) + "?tab=public-access" : undefined} />} />
          </li>)}</InventoryList>}
  </section>
}
