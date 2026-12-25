import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { hostingDemoPaths } from './hosting-demo-fixture-paths.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// Exact reviewed inert root test helpers; arbitrary executable artifacts remain refused.
const reviewedRootTestFixtures = new Set(['tests/quality/python-project-http-fixture.mjs']);

const approvedHostScripts = new Set([
  // Bounded one-shot SQLite read-only child, never a persistent service.
  'src/modules/host/node-sqlite-reader.mjs',
  'src/modules/host/site-fleet-server.mjs',
  // Shared by the standalone owned Static and Node HTTP collectors.
  'src/modules/host/traffic-history.mjs',
  'src/modules/host/traffic-store.mjs',
  'src/modules/host/traffic-http.mjs',
  'src/modules/host/traffic-node-preload.mjs',
  'src/modules/host/traffic-store.d.mts',
  'src/modules/host/site-fleet-proxy.mjs',
  'src/modules/host/site-fleet-proxy.d.mts',
  // Temporary public ingress for a verified owned static site only.
  'src/modules/host/public-static-origin.mjs',
  'src/modules/host/public-static-origin.d.mts',
  // Loopback-only Node origin; standalone publication worker uses native ESM.
  'src/modules/host/public-node-origin.mjs',
  'src/modules/host/public-node-origin.d.mts',
  // Existing NUX-03 private LAN adapter, introduced and deployed at 07158d1.
  'src/modules/host/node-lan-origin.mjs',
  'src/modules/host/quick-tunnel-session.mjs',
  'src/modules/host/quick-tunnel-session.d.mts',
  // Independent static publication worker and its private local control client.
  'src/modules/host/quick-tunnel-control.mjs',
  'src/modules/host/quick-tunnel-worker.mjs',
  'src/modules/host/lan-gateway.mjs',
  // Explicitly scoped host-only LAN control and its TypeScript ESM declaration.
  'src/modules/host/lan-control.mjs',
  'src/modules/host/lan-control.d.mts',
  // Native Android Companion IPC, fixed request validation and declarations.
  'src/modules/host/android-action-contract.d.mts',
  'src/modules/host/android-action-contract.mjs',
  'src/modules/host/remote-shell-contract.d.mts',
  'src/modules/host/remote-shell-contract.mjs',
  'src/modules/host/shizuku-companion.d.mts',
  'src/modules/host/shizuku-companion.mjs',
]);

export function validateStructure(root = repositoryRoot) {
  const errors = [];
  const manifestPath = path.join(root, 'project.structure.json');
  if (!existsSync(manifestPath)) return ['Missing project.structure.json'];
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return [`Invalid project.structure.json: ${error.message}`];
  }
  const { modules, rootDirectories, requiredFiles, documentationDirectories } = manifest;
  if (![modules, rootDirectories, requiredFiles, documentationDirectories].every(Array.isArray)) {
    return ['Incomplete structure manifest'];
  }
  if (
    new Set(modules).size !== modules.length ||
    modules.some((m) => !/^[a-z][a-z0-9-]*$/.test(m))
  ) {
    errors.push('Module names must be unique lowercase kebab-case');
  }
  const required = [
    ...requiredFiles,
    ...modules.flatMap((m) => [`src/modules/${m}/AGENTS.md`, `docs/modules/${m}.md`]),
  ];
  for (const rel of required) {
    if (!existsSync(path.join(root, rel))) errors.push(`Missing required file: ${rel}`);
  }
  const approvedRootFiles = new Set([
    ...requiredFiles.filter((p) => !p.includes('/')),
    'package-lock.json',
  ]);
  const approvedRootDirs = new Set(rootDirectories);
  const excludedDirs = new Set(manifest.excludedDirectories || []);
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (excludedDirs.has(entry.name)) continue;
    if (entry.isDirectory() && !approvedRootDirs.has(entry.name))
      errors.push(`Unexpected root directory: ${entry.name}`);
    else if (entry.isFile() && !approvedRootFiles.has(entry.name))
      errors.push(`Unexpected root file: ${entry.name}`);
  }
  const moduleRoot = path.join(root, 'src/modules');
  if (existsSync(moduleRoot)) {
    for (const entry of readdirSync(moduleRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || !modules.includes(entry.name))
        errors.push(`Unexpected module: ${entry.name}`);
    }
  }
  const docsRoots = new Set(documentationDirectories);
  function walk(dir, base) {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (excludedDirs.has(entry.name)) continue;
      const rel = path.posix.join(base, entry.name);
      if (entry.isSymbolicLink()) {
        errors.push(`Symlink not allowed: ${rel}`);
        continue;
      }
      if (entry.isDirectory()) {
        if (rel.startsWith('docs/') && !docsRoots.has(rel))
          errors.push(`Unexpected documentation directory: ${rel}`);
        if (
          rel.startsWith('src/') &&
          !['src/ui', 'src/shared', 'src/modules'].includes(rel) &&
          !/^src\/modules\/[a-z][a-z0-9-]*$/.test(rel)
        )
          errors.push(`Unexpected source directory: ${rel}`);
        walk(path.join(dir, entry.name), rel);
      } else if (entry.isFile()) {
        if (
          rel.startsWith('src/') &&
          !/\.(ts|tsx)$/.test(rel) &&
          !approvedHostScripts.has(rel) &&
          !rel.endsWith('/AGENTS.md')
        )
          errors.push(`Unsupported source artifact: ${rel}`);
        if (/^src\/.+\.(ts|tsx)$/.test(rel)) {
          const inSharedOrUi = /^src\/(ui|shared)\/.+\.(ts|tsx)$/.test(rel);
          const inRegisteredModule = modules.some((module) => {
            const prefix = 'src/modules/' + module + '/';
            if (!rel.startsWith(prefix)) return false;
            const remainder = rel.slice(prefix.length);
            return !remainder.includes('/') && /\.(ts|tsx)$/.test(remainder);
          });
          if (!inSharedOrUi && !inRegisteredModule)
            errors.push(`Unexpected source location: ${rel}`);
        }
        if (rel.startsWith('docs/') && !rel.endsWith('.md'))
          errors.push(`Unexpected documentation artifact: ${rel}`);
        if (
          rel.startsWith('scripts/') &&
          !rel.endsWith('.mjs') &&
          rel !== 'scripts/AGENTS.md' &&
          rel !== 'scripts/test-lab/package.json' &&
          rel !== 'scripts/quality/ux-lock-v1-baseline.json'
        )
          errors.push(`Unexpected script artifact: ${rel}`);
        if (
          rel.startsWith('tests/') &&
          !/\.test\.mjs$/.test(rel) &&
          rel !== 'tests/AGENTS.md' &&
          !hostingDemoPaths.has(rel) &&
          !reviewedRootTestFixtures.has(rel) &&
          rel !== 'tests/fixtures/ux-lock-legacy-source.json'
        )
          errors.push(`Unexpected test artifact: ${rel}`);
        if (rel.startsWith('docs/adr/') && !/^docs\/adr\/\d{4}-[a-z0-9-]+\.md$/.test(rel))
          errors.push(`Invalid ADR filename: ${rel}`);
        if (
          rel.startsWith('docs/checkpoints/') &&
          rel !== 'docs/checkpoints/README.md' &&
          !/^docs\/checkpoints\/\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/.test(rel)
        )
          errors.push(`Invalid checkpoint filename: ${rel}`);
        if (rel.startsWith('docs/modules/') && !modules.includes(path.basename(rel, '.md')))
          errors.push(`Unexpected module specification: ${rel}`);
      } else errors.push(`Unexpected filesystem entry: ${rel}`);
    }
  }
  for (const d of rootDirectories) walk(path.join(root, d), d);
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = validateStructure();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  } else console.log('Structure gate: PASS');
}
