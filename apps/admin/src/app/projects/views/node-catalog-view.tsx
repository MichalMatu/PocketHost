import { HostingLoading } from "@/components/hosting-loading"
import { NodeProjectPicker } from "../node-project-picker"
import type { NodeProjectController } from "../state/use-node-project-controller"

export function NodeCatalogView({ controller, projectPath, embedded }: { controller: NodeProjectController; projectPath?: (id: string) => string; embedded?: boolean }) {
  const { catalogState, projects, selectedId, busy, selected } = controller
  return <>
    {catalogState === "loading" && <HostingLoading label="Loading Node.js applications…" />}
    {catalogState === "ready" &&
      <NodeProjectPicker projects={projects} selectedId={selectedId} busy={busy} embedded={embedded}
        token={controller.token} observeRuntime={controller.ownerAuthorized && !controller.catalogReading && !busy}
        projectPath={projectPath} onSelect={controller.selectProject} />}
    {!selected && catalogState === "ready" && projects.length > 0 && !projectPath &&
      <p role="status" className="text-sm text-muted-foreground">
        Select a project above to inspect its runtime, source files and releases.
      </p>}
  </>
}
