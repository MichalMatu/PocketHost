import TermuxCenterPage from "@/app/termux/page"
import { useNodeProjectController } from "@/app/projects/state/use-node-project-controller"

export default function BackupsPage() {
  const controller = useNodeProjectController(null)
  return <TermuxCenterPage section="backups" nodeBackupsController={controller} />
}
