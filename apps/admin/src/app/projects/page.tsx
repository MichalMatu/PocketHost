import { useLocation, useSearchParams } from "react-router-dom"
import { NodeProjectsPage } from "./node-projects-page"
import { PythonProjectsPage } from "./python/python-projects-page"

export default function ProjectsPage() {
  const location = useLocation()
  const [params] = useSearchParams()
  if (params.get("runtime") === "python" &&
      (location.pathname === "/projects" || location.pathname === "/projects/new"))
    return <PythonProjectsPage adding={location.pathname === "/projects/new"} />
  return <NodeProjectsPage />
}
