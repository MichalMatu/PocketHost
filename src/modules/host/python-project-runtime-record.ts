import type { TermuxServiceAdmin } from './termux-service-admin.ts';
import type { PythonLifecycleEffects } from './python-runit-lifecycle.ts';
import { digest, type portFree } from './node-runit-probes.ts';
import type { launchPythonRelease, PythonReleaseLaunchSpec } from './python-release-launcher.ts';
import type { Exec } from './termux-admin.ts';

const RELEASE = /^r-[a-f0-9]{32}$/;
const HASH = /^[a-f0-9]{64}$/;

// Distinct from the existing Node reservation pool 19300-19331.
export const PYTHON_FIRST_PORT = 19400;
export const PYTHON_PORT_COUNT = 32;

export function specDigest(spec: PythonReleaseLaunchSpec): string {
  return digest(JSON.stringify(spec) + '\n');
}

export interface RuntimeRecord {
  schema: 1;
  id: string;
  port: number;
  selected: string;
  digest: string;
  lastGood: string | null;
  previousGood: string | null;
  phase: 'pending' | 'selected';
  dataDirectories: string[];
}

export function parsePythonRuntimeRecord(raw: string, id: string): RuntimeRecord {
  const state = JSON.parse(raw) as RuntimeRecord;
  if (
    state.schema !== 1 ||
    state.id !== id ||
    !Number.isInteger(state.port) ||
    state.port < PYTHON_FIRST_PORT ||
    state.port >= PYTHON_FIRST_PORT + PYTHON_PORT_COUNT ||
    !RELEASE.test(state.selected) ||
    !HASH.test(state.digest) ||
    (state.lastGood !== null && !RELEASE.test(state.lastGood)) ||
    (state.previousGood !== null && !RELEASE.test(state.previousGood)) ||
    !['pending', 'selected'].includes(state.phase) ||
    !Array.isArray(state.dataDirectories) ||
    state.dataDirectories.length > 32
  )
    throw new Error('Unverified Python project runtime');
  return state;
}

export interface RuntimeOptions {
  projectRoot?: string;
  snapshotRoot?: string;
  serviceRoot?: string;
  logRoot?: string;
  registerFile?: string;
  container: string;
  admin?: TermuxServiceAdmin;
  lifecycleEffects?: PythonLifecycleEffects;
  free?: typeof portFree;
  initialize?: typeof launchPythonRelease;
  retirementRun?: Exec;
}
