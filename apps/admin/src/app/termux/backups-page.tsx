import { useLocation } from "react-router-dom"
import TermuxCenterPage from "@/app/termux/page"
import { useNodeProjectController } from "@/app/projects/state/use-node-project-controller"

function ProjectBackupsPage() {
  const controller = useNodeProjectController(null)
  return <TermuxCenterPage section="project-backups" nodeBackupsController={controller} />
}

export default function BackupsPage() {
  const { pathname } = useLocation()
  if (pathname === "/project-backups") return <ProjectBackupsPage />
  return <TermuxCenterPage key={pathname} section={pathname === "/archives" ? "archives" : "backups"} />
}
