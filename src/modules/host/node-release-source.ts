import { assertStageSize } from './node-project-http-body.ts';
import {
  NODE_ENTRY_SOURCE_BYTES as ENTRY_BYTES,
  NODE_EXTRA_SOURCE_BYTES as EXTRA_BYTES,
  NODE_EXTRA_SOURCE_TOTAL_BYTES as MAX_EXTRA_TOTAL,
  NODE_ASSET_SOURCE_BYTES as MAX_ASSET_BYTES,
  NODE_SOURCE_ENVELOPE_BYTES,
} from '../../shared/node-source-capacity.ts';
import { createHash } from 'node:crypto';
import {
  closeSync,
  constants,
  existsSync,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from 'node:fs';
import path from 'node:path';
import {
  validatedEntries,
  verifyAttestedSourceFile,
  type AttestedSourceFile,
} from './hosting-source-artifact.ts';
import {
  planNodeDependencies,
  parseNodeDirectEntrypoint,
  type NodeDependencyPlan,
} from '../../shared/node-dependency-plan.ts';
import { parseNodeRuntimeConfig } from '../../shared/node-runtime-config.ts';

export const RELEASE = /^r-[a-f0-9]{32}$/;
const MAX_INPUT = NODE_SOURCE_ENVELOPE_BYTES;
export const RELEASE_PROOF = '.pockethost-node-source.json';
export const EXTRA_MANIFEST = '.pockethost-node-extra-files.json';
export const ASSET_MANIFEST = '.pockethost-node-asset-files.json';
export const ARTIFACT_MANIFEST = '.pockethost-node-artifact.json';
// Internal, measured qualification envelope only; existing JSON route limits are unchanged.
export const NODE_ARTIFACT_BUDGET = {
  maxFiles: 64,
  maxFileBytes: MAX_INPUT,
  maxTotalBytes: 8 * 1024 * 1024,
  maxPathBytes: 160,
  maxDepth: 8,
};
const ARTIFACT_MANIFEST_BYTES = 64 * 1024;
type NodeAttestedFile = AttestedSourceFile & { kind: 'root' | 'extra' | 'asset' };
type VerifiedNodeSource = {
  manifest: string;
  lock: string;
  server: string;
  extraFiles?: Record<string, string>;
  assetFiles?: Record<string, string>;
};
const MAX_ASSET_FILES = 12;
const MAX_ASSET_TOTAL = 512 * 1024;
const MAX_EXTRA_FILES = 32;
/** Text-only source allowlist. No dotfiles, absolute paths or executable hooks. */
export function validNodeExtraPath(name: string): boolean {
  return (
    name.length <= 160 &&
    (/^(?:src|public)\/(?:[A-Za-z0-9_-]+\/){0,6}[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}\.(?:js|jsx|ts|tsx|css|html|json|svg|txt|md)$/.test(
      name,
    ) ||
      /^(?:[A-Za-z0-9][A-Za-z0-9_-]{0,79}\.(?:html|css|js|svg)|public-files\.json|vite\.config\.(?:js|mjs|ts)|tsconfig(?:\.[a-z0-9_-]+)?\.json|postcss\.config\.(?:js|cjs)|tailwind\.config\.(?:js|ts))$/.test(
        name,
      ))
  );
}
function cleanExtras(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RangeError('Invalid extra Node source files');
  const source = input as Record<string, unknown>;
  const names = Object.keys(source).sort();
  if (names.length > MAX_EXTRA_FILES) throw new RangeError('Extra Node file count exceeds limit');
  const result: Record<string, string> = {};
  let total = 0;
  for (const name of names) {
    const value = source[name];
    if (
      !validNodeExtraPath(name) ||
      typeof value !== 'string' ||
      !value.trim() ||
      value.includes('\0') ||
      Buffer.byteLength(value) > EXTRA_BYTES
    )
      throw new RangeError('Unsafe extra Node source path or content');
    total += Buffer.byteLength(name) + Buffer.byteLength(value);
    if (total > MAX_EXTRA_TOTAL) throw new RangeError('Extra Node source exceeds 192 KiB');
    result[name] = value;
  }
  return result;
}

/** Strict binary-only asset allowlist; never permits nested project hooks or dotfiles. */
export function validNodeAssetPath(name: string): boolean {
  return (
    name.length <= 160 &&
    /^(?:public|src\/assets)\/(?:[A-Za-z0-9_-]+\/){0,5}[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}\.(?:png|jpg|jpeg|webp|gif|ico|woff2)$/.test(
      name,
    )
  );
}
export function decodeNodeAsset(name: string, encoded: unknown): Buffer {
  if (
    !validNodeAssetPath(name) ||
    typeof encoded !== 'string' ||
    encoded.length < 8 ||
    encoded.length > Math.ceil(MAX_ASSET_BYTES / 3) * 4 + 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)
  )
    throw new RangeError('Unsafe Node binary asset path or encoding');
  const bytes = Buffer.from(encoded, 'base64');
  if (bytes.length < 12 || bytes.length > MAX_ASSET_BYTES || bytes.toString('base64') !== encoded)
    throw new RangeError('Invalid or oversized Node binary asset');
  const ext = name.split('.').at(-1);
  const matching =
    ext === 'png'
      ? bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
      : ext === 'jpg' || ext === 'jpeg'
        ? bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))
        : ext === 'webp'
          ? bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP'
          : ext === 'gif'
            ? ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6))
            : ext === 'ico'
              ? bytes.subarray(0, 4).equals(Buffer.from('00000100', 'hex'))
              : ext === 'woff2'
                ? bytes.toString('ascii', 0, 4) === 'wOF2'
                : false;
  if (!matching) throw new RangeError('Node binary asset format mismatch');
  return bytes;
}
function cleanAssets(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RangeError('Invalid Node binary asset manifest');
  const names = Object.keys(input).sort();
  if (names.length > MAX_ASSET_FILES) throw new RangeError('Node asset file budget exceeded');
  const normalized: Record<string, string> = {};
  let bytes = 0;
  for (const name of names) {
    const content = decodeNodeAsset(name, (input as Record<string, unknown>)[name]);
    bytes += content.length;
    if (bytes > MAX_ASSET_TOTAL) throw new RangeError('Node binary assets exceed 512 KB');
    normalized[name] = content.toString('base64');
  }
  return normalized;
}
export function privateBytes(filename: string): Buffer {
  const stat = lstatSync(filename);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1 ||
    stat.uid !== process.getuid?.() ||
    (stat.mode & 0o077) !== 0 ||
    stat.size < 12 ||
    stat.size > MAX_ASSET_BYTES
  )
    throw new Error('Unsafe private Node binary asset file');
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const live = fstatSync(fd);
    if (
      live.ino !== stat.ino ||
      live.dev !== stat.dev ||
      live.size !== stat.size ||
      live.nlink !== 1 ||
      !live.isFile()
    )
      throw new Error('Node binary asset changed during read');
    const bytes = readFileSync(fd);
    if (bytes.length !== live.size || fstatSync(fd).mtimeMs !== live.mtimeMs)
      throw new Error('Node binary asset changed during read');
    return bytes;
  } finally {
    closeSync(fd);
  }
}

export function digest(contents: string): string {
  return createHash('sha256').update(contents).digest('hex');
}

export interface NodeSourceInput {
  packageJson: unknown;
  packageLock: unknown;
  serverSource: string;
  extraFiles?: Record<string, string>;
  assetFiles?: Record<string, string>;
}
export function ownedDirectory(location: string): void {
  if (!path.isAbsolute(location)) throw new Error('Owned node root must be absolute');
  const s = lstatSync(location);
  if (
    !s.isDirectory() ||
    s.isSymbolicLink() ||
    realpathSync(location) !== location ||
    s.uid !== process.getuid?.() ||
    (s.mode & 0o077) !== 0
  ) {
    throw new Error('Unsafe private Node project directory');
  }
}
export function privateFile(filename: string, maximum = MAX_INPUT): string {
  const s = lstatSync(filename);
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    s.nlink !== 1 ||
    s.uid !== process.getuid?.() ||
    (s.mode & 0o077) !== 0 ||
    s.size > maximum
  ) {
    throw new Error('Unsafe private Node project file');
  }
  const fd = openSync(filename, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const live = fstatSync(fd);
    if (
      !live.isFile() ||
      live.nlink !== 1 ||
      live.uid !== s.uid ||
      live.ino !== s.ino ||
      live.size > maximum
    )
      throw new Error('Unsafe Node file identity');
    return readFileSync(fd, 'utf8');
  } finally {
    closeSync(fd);
  }
}
export function cleanSource(
  input: unknown,
  expectedEntrypoint = 'server.mjs',
): {
  manifest: string;
  lock: string;
  source: string;
  plan: NodeDependencyPlan;
  extraFiles: Record<string, string>;
  assetFiles: Record<string, string>;
} {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RangeError('Invalid Node source envelope');
  const keys = Object.keys(input);
  if (
    keys.length < 3 ||
    keys.length > 5 ||
    !['packageJson', 'packageLock', 'serverSource'].every((k) => Object.hasOwn(input, k)) ||
    keys.some(
      (k) =>
        !['packageJson', 'packageLock', 'serverSource', 'extraFiles', 'assetFiles'].includes(k),
    )
  )
    throw new RangeError('Invalid Node source envelope');
  const source = input as NodeSourceInput;
  const extraFiles = source.extraFiles === undefined ? {} : cleanExtras(source.extraFiles);
  const assetFiles = source.assetFiles === undefined ? {} : cleanAssets(source.assetFiles);
  if (
    typeof source.serverSource !== 'string' ||
    !source.serverSource.trim() ||
    source.serverSource.includes('\0') ||
    Buffer.byteLength(source.serverSource) > ENTRY_BYTES
  ) {
    throw new RangeError('Invalid or oversized Node entry source');
  }
  const manifest = JSON.stringify(source.packageJson);
  const lock = JSON.stringify(source.packageLock);
  if (typeof manifest !== 'string' || typeof lock !== 'string')
    throw new RangeError('Invalid Node manifest or lock');
  assertStageSize(MAX_INPUT, manifest, lock, source.serverSource, extraFiles, assetFiles);
  parseNodeRuntimeConfig(source.packageJson);
  const plan = planNodeDependencies(source.packageJson, source.packageLock);
  const pkg = source.packageJson as { scripts?: { start?: unknown } };
  // Legacy callers remain canonical; compact callers bind the exact reviewed direct entrypoint.
  if (parseNodeDirectEntrypoint(pkg.scripts?.start) !== expectedEntrypoint) {
    throw new RangeError(
      expectedEntrypoint === 'server.mjs'
        ? 'Node starter must use node server.mjs'
        : 'Node artifact launch entrypoint does not match manifest',
    );
  }
  return { manifest, lock, source: source.serverSource, plan, extraFiles, assetFiles };
}

/** Source release excludes separately attested package/build files. */
function verifySourceLayout(
  folder: string,
  sourceFiles: ReadonlyArray<NodeAttestedFile>,
  proofFiles: ReadonlyArray<string>,
): void {
  const expected = new Map<string, Set<string>>();
  const at = (location: string, entry: string) => {
    if (!expected.has(location)) expected.set(location, new Set());
    expected.get(location)!.add(entry);
  };
  for (const name of proofFiles) at('', name);
  for (const file of sourceFiles) {
    const parts = file.relative.split('/');
    for (let i = 0; i < parts.length; i++) at(parts.slice(0, i).join('/'), parts[i]!);
  }
  for (const [relative, entries] of expected) {
    const target = relative ? path.join(folder, relative) : folder;
    const actual = readdirSync(target);
    // Package/build output stays at release root, not in source.
    const allowed = relative === '' ? new Set([...entries, 'node_modules', 'dist']) : entries;
    if (actual.some((name) => !allowed.has(name)))
      throw new Error('Unexpected file in attested Node source release');
    if (relative === '') {
      for (const name of ['node_modules', 'dist']) {
        const candidate = path.join(folder, name);
        if (!existsSync(candidate)) continue;
        const stat = lstatSync(candidate);
        if (stat.isSymbolicLink() || !stat.isDirectory() || stat.uid !== process.getuid?.())
          throw new Error('Unsafe Node release dependency or build directory');
      }
    }
  }
}

/** Verify source bytes without activating an archived project. */
export function reviewedArtifactEntrypoint(manifest: string): string {
  const pkg = JSON.parse(manifest) as { scripts?: { start?: unknown } } | null;
  const entrypoint = parseNodeDirectEntrypoint(pkg?.scripts?.start);
  if (!entrypoint)
    throw new RangeError('Node artifact requires one reviewed direct root Node entrypoint');
  return entrypoint;
}

function artifactKind(relative: string, entrypoint: string): NodeAttestedFile['kind'] {
  if (['package.json', 'package-lock.json', entrypoint].includes(relative)) return 'root';
  if (validNodeExtraPath(relative)) return 'extra';
  if (validNodeAssetPath(relative)) return 'asset';
  throw new RangeError('Unsafe Node artifact source path');
}

export function canonicalArtifactFiles(
  input: unknown,
  persisted: boolean,
  entrypoint: string,
): NodeAttestedFile[] {
  if (!Array.isArray(input)) throw new RangeError('Invalid Node artifact descriptor');
  const files = input.map((item): NodeAttestedFile => {
    if (
      !item ||
      typeof item !== 'object' ||
      Array.isArray(item) ||
      Object.keys(item).sort().join(',') !==
        (persisted ? 'bytes,kind,relative,sha256' : 'bytes,relative,sha256') ||
      typeof item.relative !== 'string' ||
      typeof item.sha256 !== 'string' ||
      !/^[a-f0-9]{64}$/.test(item.sha256)
    )
      throw new RangeError('Invalid Node artifact descriptor');
    const kind = artifactKind(item.relative, entrypoint);
    if (persisted && item.kind !== kind) throw new RangeError('Node artifact file kind mismatch');
    return { relative: item.relative, bytes: item.bytes, sha256: item.sha256, kind };
  });
  // Shared case-insensitive aliases, prefix collisions, path and byte budgets.
  validatedEntries(files, NODE_ARTIFACT_BUDGET);
  if (files.filter((f) => f.kind === 'root').length !== 3)
    throw new RangeError('Node artifact requires the three root source files');
  return files.sort((x, y) => (x.relative < y.relative ? -1 : x.relative > y.relative ? 1 : 0));
}

export function inspectArtifactPayload(
  folder: string,
  files: ReadonlyArray<NodeAttestedFile>,
  entrypoint: string,
) {
  ownedDirectory(folder);
  for (const file of files) {
    verifyAttestedSourceFile(folder, file);
    const filename = path.join(folder, file.relative);
    if (file.kind === 'extra') {
      const text = privateFile(filename, EXTRA_BYTES);
      cleanExtras({ [file.relative]: text }); // Existing per-file text policy, never a full map.
      if (Buffer.byteLength(text) !== file.bytes || digest(text) !== file.sha256)
        throw new Error('Node artifact text bytes mismatch');
    } else if (file.kind === 'asset') {
      const bytes = privateBytes(filename);
      decodeNodeAsset(file.relative, bytes.toString('base64')); // Existing signature and per-file policy.
      if (createHash('sha256').update(bytes).digest('hex') !== file.sha256)
        throw new Error('Node artifact asset bytes mismatch');
    }
  }
  const manifest = privateFile(path.join(folder, 'package.json'));
  const lock = privateFile(path.join(folder, 'package-lock.json'));
  const server = privateFile(path.join(folder, entrypoint), ENTRY_BYTES);
  for (const [relative, text] of [
    ['package.json', manifest],
    ['package-lock.json', lock],
    [entrypoint, server],
  ] as const) {
    const entry = files.find((f) => f.relative === relative)!;
    if (Buffer.byteLength(text) !== entry.bytes || digest(text) !== entry.sha256)
      throw new Error('Node artifact root bytes mismatch');
  }
  if (Buffer.byteLength(manifest) + Buffer.byteLength(lock) + Buffer.byteLength(server) > MAX_INPUT)
    throw new RangeError('Node artifact root source exceeds limit');
  const root = cleanSource(
    {
      packageJson: JSON.parse(manifest),
      packageLock: JSON.parse(lock),
      serverSource: server,
    },
    entrypoint,
  );
  const source: VerifiedNodeSource = { manifest, lock, server };
  return { source, plan: root.plan };
}

export function readCompactNodeRelease(
  folder: string,
  releaseId: string,
  proof: Record<string, unknown>,
) {
  if (
    Object.keys(proof).sort().join(',') !==
      'artifactDigest,id,lockDigest,manifestDigest,owner,schema,sourceDigest' ||
    proof.schema !== 4 ||
    proof.owner !== 'pockethost-node-source' ||
    proof.id !== releaseId
  )
    throw new Error('Invalid Node artifact release proof');
  const manifest = privateFile(path.join(folder, 'package.json'));
  if (digest(manifest) !== proof.manifestDigest)
    throw new Error('Node artifact root proof mismatch');
  const entrypoint = reviewedArtifactEntrypoint(manifest);
  const raw = privateFile(path.join(folder, ARTIFACT_MANIFEST), ARTIFACT_MANIFEST_BYTES);
  const sourceFiles = canonicalArtifactFiles(JSON.parse(raw), true, entrypoint);
  if (JSON.stringify(sourceFiles) !== raw || digest(raw) !== proof.artifactDigest)
    throw new Error('Node artifact manifest digest mismatch');
  const { source, plan } = inspectArtifactPayload(folder, sourceFiles, entrypoint);
  if (
    digest(source.manifest) !== proof.manifestDigest ||
    digest(source.lock) !== proof.lockDigest ||
    digest(source.server) !== proof.sourceDigest
  )
    throw new Error('Node artifact root proof mismatch');
  const sourceProofFiles = [RELEASE_PROOF, ARTIFACT_MANIFEST];
  verifySourceLayout(folder, sourceFiles, sourceProofFiles);
  return {
    folder,
    plan,
    sourceFiles,
    sourceProofFiles,
    source,
    entrypoint,
    sourceRevisionEvidence: JSON.stringify({ schema: 4, artifactDigest: proof.artifactDigest }),
  };
}

export function readVerifiedNodeRelease(projectFolder: string, releaseId: string) {
  if (!RELEASE.test(releaseId)) throw new RangeError('Invalid Node release');
  const folder = path.join(projectFolder, 'releases', releaseId);
  ownedDirectory(folder);
  // Unproven legacy candidates require re-staging before runtime.
  const rawProof: unknown = JSON.parse(privateFile(path.join(folder, RELEASE_PROOF), 1024));
  if (!rawProof || typeof rawProof !== 'object' || Array.isArray(rawProof))
    throw new Error('Missing verified Node release source');
  const proof = rawProof as Record<string, unknown>;
  if (proof.schema === 4) return readCompactNodeRelease(folder, releaseId, proof);
  const manifestText = privateFile(path.join(folder, 'package.json'));
  const lockText = privateFile(path.join(folder, 'package-lock.json'));
  const sourceText = privateFile(path.join(folder, 'server.mjs'), ENTRY_BYTES);
  const assetExtended = proof.schema === 3;
  const extended = proof.schema === 2 || assetExtended;
  const expectedKeys = assetExtended
    ? 'assetFilesDigest,extraFilesDigest,id,lockDigest,manifestDigest,owner,schema,sourceDigest'
    : extended
      ? 'extraFilesDigest,id,lockDigest,manifestDigest,owner,schema,sourceDigest'
      : 'id,lockDigest,manifestDigest,owner,schema,sourceDigest';
  if (
    Object.keys(proof).sort().join(',') !== expectedKeys ||
    ![1, 2, 3].includes(proof.schema as number) ||
    proof.owner !== 'pockethost-node-source' ||
    proof.id !== releaseId ||
    proof.manifestDigest !== digest(manifestText) ||
    proof.lockDigest !== digest(lockText) ||
    proof.sourceDigest !== digest(sourceText)
  )
    throw new Error('Node release source digest mismatch');
  const sourceFiles: Array<AttestedSourceFile & { kind: 'root' | 'extra' | 'asset' }> = [
    {
      relative: 'package.json',
      bytes: Buffer.byteLength(manifestText),
      sha256: digest(manifestText),
      kind: 'root',
    },
    {
      relative: 'package-lock.json',
      bytes: Buffer.byteLength(lockText),
      sha256: digest(lockText),
      kind: 'root',
    },
    {
      relative: 'server.mjs',
      bytes: Buffer.byteLength(sourceText),
      sha256: digest(sourceText),
      kind: 'root',
    },
  ];
  const sourceProofFiles = [
    RELEASE_PROOF,
    ...(extended ? [EXTRA_MANIFEST] : []),
    ...(assetExtended ? [ASSET_MANIFEST] : []),
  ];
  let extraFiles: Record<string, string> | undefined;
  if (extended) {
    const extraJson = privateFile(path.join(folder, EXTRA_MANIFEST), MAX_INPUT);
    const extras = cleanExtras(JSON.parse(extraJson));
    if (
      (!Object.keys(extras).length && !assetExtended) ||
      digest(JSON.stringify(extras)) !== proof.extraFilesDigest ||
      extraJson !== JSON.stringify(extras)
    )
      throw new Error('Node extra source manifest digest mismatch');
    for (const [name, expected] of Object.entries(extras)) {
      const parts = name.split('/');
      let current = folder;
      for (const part of parts.slice(0, -1)) {
        current = path.join(current, part);
        ownedDirectory(current);
      }
      if (privateFile(path.join(folder, name), EXTRA_BYTES) !== expected)
        throw new Error('Node extra source file digest mismatch');
      sourceFiles.push({
        relative: name,
        bytes: Buffer.byteLength(expected),
        sha256: digest(expected),
        kind: 'extra',
      });
    }
    extraFiles = extras;
  }
  let assetFiles: Record<string, string> | undefined;
  if (assetExtended) {
    const assetsJson = privateFile(path.join(folder, ASSET_MANIFEST), 750 * 1024);
    const assets = cleanAssets(JSON.parse(assetsJson));
    if (
      !Object.keys(assets).length ||
      assetsJson !== JSON.stringify(assets) ||
      digest(assetsJson) !== proof.assetFilesDigest
    )
      throw new Error('Node binary asset manifest digest mismatch');
    for (const [name, expected] of Object.entries(assets)) {
      let current = folder;
      for (const segment of name.split('/').slice(0, -1)) {
        current = path.join(current, segment);
        ownedDirectory(current);
      }
      const bytes = privateBytes(path.join(folder, name));
      if (bytes.toString('base64') !== expected)
        throw new Error('Node binary asset digest mismatch');
      sourceFiles.push({
        relative: name,
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        kind: 'asset',
      });
    }
    assetFiles = assets;
  }
  verifySourceLayout(folder, sourceFiles, sourceProofFiles);
  const manifest = JSON.parse(manifestText);
  const lockfile = JSON.parse(lockText);
  const plan = planNodeDependencies(manifest, lockfile);
  if (
    parseNodeDirectEntrypoint((manifest as { scripts?: { start?: unknown } }).scripts?.start) !==
    'server.mjs'
  ) {
    throw new Error('Unsupported Node release entrypoint');
  }
  const source: VerifiedNodeSource = {
    manifest: manifestText,
    lock: lockText,
    server: sourceText,
    ...(extraFiles ? { extraFiles } : {}),
    ...(assetFiles ? { assetFiles } : {}),
  };
  return {
    folder,
    plan,
    sourceFiles,
    sourceProofFiles,
    source,
    entrypoint: 'server.mjs',
    sourceRevisionEvidence: JSON.stringify(source),
  };
}
