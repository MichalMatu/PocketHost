import { Navigate } from "react-router-dom"

/** Legacy direct URL; the API panel has one canonical home. */
export default function AgentsPage() {
  return <Navigate to="/local-agent?tab=api" replace />
}
