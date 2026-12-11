import type { PythonDeploymentRelease } from "./python-project-client"

// Suggest only directory-named path bindings from the reviewed release.
// Other paths may refer to files. SQLite parents are handled by the host.
export function suggestPythonDataDirectories(data: PythonDeploymentRelease["data"]): string[] {
  if (data?.layout !== "environment") return []
  return [...new Set(data.bindings
    .filter(binding => binding.format === "path" && /(?:^|_)(?:DIR|DIRECTORY)$/.test(binding.environment))
    .map(binding => binding.path))]
}
