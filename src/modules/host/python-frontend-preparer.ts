import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { absent, checkedDirectory } from './node-runit-storage.ts';
import {
  outputProof,
  runReviewedFrontendBuild,
  stageNodeBuildBinaries,
} from './node-build-preparer.ts';
import { runReviewedFrontendInstall } from './node-dependency-preparer.ts';

interface FrontendPreparation {
  releaseRoot: string;
  frontendDirectory: string;
  reviewedBuildScript: string;
  reviewedCommands: Readonly<Record<string, string>>;
  verifyCandidate: () => void;
}

type RunStep = (workspace: string) => Promise<void>;

function digest(file: string): string {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.uid !== process.getuid?.())
    throw new Error('Expected regular frontend manifest');
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

/** The owning release adapter attests all source files and the inactive candidate.
 * Build a disposable copy using existing npm machinery, publish only verified dist.
 * On failure retain scratch and never issue a successful preparation receipt.
 */
export async function preparePythonFrontend(
  spec: FrontendPreparation,
  install: RunStep = runReviewedFrontendInstall,
  build: RunStep = runReviewedFrontendBuild,
) {
  const { releaseRoot, frontendDirectory, reviewedBuildScript } = spec;
  if (
    frontendDirectory !== '.' &&
    (frontendDirectory.split('/').some((part) => !part || part === '.' || part === '..') ||
      /[\\\r\n\0]/.test(frontendDirectory))
  )
    throw new Error('Invalid reviewed frontend directory');
  spec.verifyCandidate();
  checkedDirectory(releaseRoot);
  if ((lstatSync(releaseRoot).mode & 0o077) !== 0)
    throw new Error('Expected private release directory');
  const source = path.join(releaseRoot, 'source');
  const frontend = path.join(source, frontendDirectory);
  checkedDirectory(source);
  checkedDirectory(frontend);
  const target = path.join(frontend, 'dist');
  const scratch = path.join(releaseRoot, '.python-frontend-build');
  const receipt = path.join(releaseRoot, '.python-frontend-prepared.json');
  if (
    !absent(scratch) ||
    !absent(receipt) ||
    !absent(target) ||
    !absent(path.join(frontend, 'node_modules'))
  )
    throw new Error('Existing frontend preparation requires reconciliation');

  const manifest = path.join(frontend, 'package.json');
  const lock = path.join(frontend, 'package-lock.json');
  const manifestSha256 = digest(manifest);
  const lockSha256 = digest(lock);
  const pkg = JSON.parse(readFileSync(manifest, 'utf8')) as { scripts?: { build?: unknown } };
  if (!reviewedBuildScript.trim() || pkg.scripts?.build !== reviewedBuildScript)
    throw new Error('Frontend build differs from reviewed script');

  mkdirSync(scratch, { mode: 0o700 });
  const copiedSource = path.join(scratch, 'source');
  cpSync(source, copiedSource, { recursive: true, force: false, errorOnExist: true });
  const workspace = path.join(copiedSource, frontendDirectory);
  checkedDirectory(workspace);
  chmodSync(workspace, 0o700);
  const verifyInputs = (): void => {
    spec.verifyCandidate();
    if (
      digest(manifest) !== manifestSha256 ||
      digest(lock) !== lockSha256 ||
      digest(path.join(workspace, 'package.json')) !== manifestSha256 ||
      digest(path.join(workspace, 'package-lock.json')) !== lockSha256
    )
      throw new Error('Reviewed frontend inputs changed');
  };
  verifyInputs();
  await install(workspace);
  verifyInputs();
  stageNodeBuildBinaries(workspace, spec.reviewedCommands);
  await build(workspace);
  verifyInputs();

  const dist = path.join(workspace, 'dist');
  if (!absent(path.join(dist, '.pockethost-node-build.json')))
    throw new Error('Unexpected artifact metadata');
  const artifact = outputProof(dist);
  if (!lstatSync(path.join(dist, 'index.html')).isFile())
    throw new Error('Frontend build has no regular index.html');
  if (!absent(target) || !absent(receipt))
    throw new Error('Frontend target changed before publication');
  renameSync(dist, target);
  const published = outputProof(target);
  if (published.treeDigest !== artifact.treeDigest)
    throw new Error('Published frontend differs from verified artifact');
  const proof = { manifestSha256, lockSha256, ...published };
  writeFileSync(receipt, JSON.stringify(proof) + '\n', { flag: 'wx', mode: 0o600 });
  return proof;
}
