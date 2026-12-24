// Owner-approved 10 December Python HTTP registration, after exact Demo removal.
// No other Vite changes are admitted; the immutable accepted baseline stays fixed.
export function approvedPythonRegistration(source) {
  const importAnchor = 'import { defineConfig } from "vite"\n';
  const pluginAnchor =
    'androidActionApi(), networkAccessApi(), termuxToolsApi(), termuxAdminApi()],';
  if (source.split(importAnchor).length !== 2 || source.split(pluginAnchor).length !== 2)
    return null;
  return source
    .replace(
      importAnchor,
      importAnchor +
        'import { createPythonProjectHttpApi } from "../../src/modules/host/python-project-http.ts"\n',
    )
    .replace(
      pluginAnchor,
      'androidActionApi(), networkAccessApi(), termuxToolsApi(), termuxAdminApi(), {\n' +
        '      name: "pockethost-owned-python-projects",\n' +
        '      apply: "serve",\n' +
        '      configureServer(server) {\n' +
        '        server.middlewares.use("/api/v1/python-projects", createPythonProjectHttpApi())\n' +
        '      },\n' +
        '    }],',
    );
}
