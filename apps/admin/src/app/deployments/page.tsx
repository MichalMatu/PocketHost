import { Navigate } from "react-router-dom"

/** Legacy bookmarks resolve to the canonical project overview. */
export default function DeploymentsPage() {
  return <Navigate to="/hosting" replace />
}
