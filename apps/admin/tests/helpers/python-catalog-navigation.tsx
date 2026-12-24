import { useNavigate } from "react-router-dom"

export function CatalogNavigation() {
  const navigate = useNavigate()
  return <button onClick={() => navigate("/projects?runtime=python")}>Open catalog</button>
}
