import { HostingProjectRow } from "@/components/hosting-project-row"
import { InventoryList } from "@/components/inventory-card"
import type { Project } from "./node-project-client"

type ProjectChoice = Pick<Project, "id" | "name"> & Partial<Pick<Project, "candidateRelease">>

type Props = {
  projects: ProjectChoice[]
  selectedId: string
  busy: boolean
  embedded?: boolean
  onSelect: (project: ProjectChoice) => void
}

/** Presentation only; the parent retains project selection and API effects. */
export function NodeProjectPicker({ projects, selectedId, busy, onSelect, embedded }: Props) {
  return <section aria-label="Owned projects" className={embedded ? "divide-y" : "divide-y rounded-lg border"}>
      {projects.length === 0
        ? <p className={embedded ? "text-muted-foreground text-sm" : "p-4 text-muted-foreground text-sm"}>No Node projects yet.</p>
        : <InventoryList>{projects.map(project =>
          <li key={project.id}>
            <HostingProjectRow name={project.name} status={project.candidateRelease ? "Source ready" : "No source"}
              statusVariant={project.candidateRelease ? "secondary" : "outline"}
              selected={selectedId === project.id} disabled={busy} onSelect={() => onSelect(project)} />
          </li>)}</InventoryList>}
  </section>
}
