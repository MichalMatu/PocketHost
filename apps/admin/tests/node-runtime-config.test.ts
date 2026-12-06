import { expect, it } from "vitest"
import { editRuntimeConfig } from "@/app/projects/views/node-runtime-config-view"

it("edits only the runtime manifest field and preserves package dependencies", () => {
  const manifest = JSON.stringify({ name: "fixture", scripts: { start: "node server.mjs" }, dependencies: { express: "^5.0.0" } })
  expect(JSON.parse(editRuntimeConfig(manifest, { APP_LABEL: "demo" }, true))).toEqual({
    ...JSON.parse(manifest), pockethostRuntime: { environment: { APP_LABEL: "demo" }, persistentData: true },
  })
  expect(() => editRuntimeConfig(manifest, { NODE_OPTIONS: "--import=x" }, false)).toThrow(/non-secret/)
  expect(() => editRuntimeConfig(manifest, { APP_TOKEN: "fixture" }, false)).toThrow(/non-secret/)
})
