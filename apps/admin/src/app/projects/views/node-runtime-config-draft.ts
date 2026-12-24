import { parseNodeRuntimeConfig } from "../../../../../../src/shared/node-runtime-config"

export function editRuntimeConfig(manifest: string, environment: Record<string, string>, persistentData: boolean) {
  const pkg = JSON.parse(manifest)
  parseNodeRuntimeConfig(pkg)
  const updated = { ...pkg, pockethostRuntime: { environment, persistentData } }
  parseNodeRuntimeConfig(updated)
  return JSON.stringify(updated, null, 2)
}
