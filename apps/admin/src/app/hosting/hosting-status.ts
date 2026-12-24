type ProcessState = "running" | "stopped" | "unknown" | "not-provisioned" | null | undefined

export function hostingProcessLabel(state: ProcessState) {
  switch (state) {
    case "running": return "Running"
    case "stopped": return "Stopped"
    case "unknown": return "Unknown"
    case "not-provisioned": return "Not deployed"
    default: return "Unverified"
  }
}

export function hostingSourceLabel(configured: boolean) {
  return configured ? "Source configured" : "Draft"
}

export function hostingHttpLabel(observation: boolean | "not-probed" | "check-failed" | null, checking: boolean) {
  if (checking) return "Checking…"
  if (observation === true) return "Ready"
  if (observation === false) return "Not ready"
  if (observation === "not-probed") return "Not probed"
  if (observation === "check-failed") return "Check failed"
  return "Not checked"
}
