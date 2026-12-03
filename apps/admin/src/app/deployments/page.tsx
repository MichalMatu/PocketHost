import { Navigate } from "react-router-dom"

/** Legacy bookmarks resolve to the static website catalog. */
export default function DeploymentsPage() {
  return <Navigate to="/sites" replace />
}
