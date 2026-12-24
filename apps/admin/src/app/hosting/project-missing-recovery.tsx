import { buttonVariants } from "@/components/ui/button"

export function ProjectMissingRecovery({ projectId }: { projectId?: string | null }) {
  const href = projectId && /^(?:site|node|python)-[a-f0-9]{32}$/.test(projectId)
    ? "/archives?project=" + projectId : "/archives"
  return <>
    <p role="alert" className="text-sm">Project not found. It may have been archived.</p>
    <a href={href} className={buttonVariants({ variant: "link" })}>Check Archives</a>
  </>
}
