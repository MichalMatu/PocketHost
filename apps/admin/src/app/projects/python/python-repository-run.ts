import type { PythonSourcePreview, PythonStageConfig } from "./python-project-client"
import { reviewPythonRuntimeSelection, reviewPythonHttpSelection } from "../../../../../../src/shared/python-runtime-selection"

export function pythonRepositoryLaunch(preview: PythonSourcePreview): PythonStageConfig | null {
  const { plan, httpSuggestions } = preview
  if (!plan?.entrypoint || !plan.requirementsFile || plan.issues.length || plan.frontend ||
      preview.guestPackageSuggestions.length || !httpSuggestions) return null
  const runtime = reviewPythonRuntimeSelection(preview.paths, {
    source: { entrypoint: plan.entrypoint, requirementsFile: plan.requirementsFile, frontendDirectory: null },
    profile: "debian12-arm64", guestPackages: [], entrypointArgs: [], initializationArgs: null,
  })
  return {
    runtime: { ...runtime, profile: "debian12-arm64" },
    http: reviewPythonHttpSelection(httpSuggestions),
    data: { layout: "environment", bindings: [] },
    frontend: null,
    environment: {},
  }
}
