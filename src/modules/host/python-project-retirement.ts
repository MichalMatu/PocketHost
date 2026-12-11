import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  renameSync,
  writeFileSync,
  type Stats,
} from 'node:fs';
import path from 'node:path';
import { absent, checkedDirectory } from './node-runit-storage.ts';
import { pollOwnedNode, type portFree, type readUnitStatusAsync } from './node-runit-probes.ts';
import { PythonRunitUnit, PYTHON_ARCHIVE_INTENT, PYTHON_SWITCH_INTENT } from './python-runit-unit.ts';
import { acquireStandaloneLifecycleLock } from './termux-file-attestation.ts';
import { readRunitRegistry, writeRunitRegistry } from './termux-runit-registry.ts';
import { executeFixed, type Exec } from './termux-admin.ts';

const PREFIX = '/data/data/com.termux/files/usr';
const LOCK = '.h3-standalone-lifecycle.lock';

function privateDirectory(folder: string): Stats {
  checkedDirectory(folder);
  const proof = lstatSync(folder);
  if ((proof.mode & 0o077) !== 0) throw new Error('Unsafe Python archive directory');
  return proof;
}

function sameInode(before: Stats, after: Stats): boolean {
  return before.dev === after.dev && before.ino === after.ino && before.uid === after.uid;
}

function moveOwned(source: string, target: string, proof: Stats): void {
  if (!sameInode(proof, privateDirectory(source)) || !absent(target))
    throw new Error('Python archive move identity changed');
  renameSync(source, target);
  if (!absent(source) || !sameInode(proof, privateDirectory(target)))
    throw new Error('Python archive move readback failed');
}

function fifoProof(file: string): Stats {
  checkedDirectory(path.dirname(file));
  const proof = lstatSync(file);
  if (!proof.isFIFO() || proof.uid !== process.getuid?.() || proof.nlink !== 1)
    throw new Error('Python runit supervisor evidence unavailable');
  return proof;
}

// Opening the exact runit ok FIFO for nonblocking write without writing any
// bytes distinguishes a listening supervisor from an exited one (ENXIO).
function supervisorListening(file: string, proof: Stats): boolean {
  if (!sameInode(proof, fifoProof(file)))
    throw new Error('Python runit supervisor identity changed');
  let fd: number;
  try {
    fd = openSync(file, constants.O_WRONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === 'ENXIO' &&
      sameInode(proof, fifoProof(file))
    )
      return false;
    throw error;
  }
  try {
    if (!sameInode(proof, fstatSync(fd)) || !sameInode(proof, fifoProof(file)))
      throw new Error('Python runit supervisor identity changed');
    return true;
  } finally {
    closeSync(fd);
  }
}

/** Caller holds the Python root lifecycle lock. Retain the whole project,
 * exact unit and log directory. An incomplete tombstone blocks all replay
 * and leaves the active project record reserving its port until final move.
 */
export async function retireStoppedPython(options: {
  root: string;
  id: string;
  serviceRoot: string;
  logRoot: string;
  registerFile: string;
  units: PythonRunitUnit;
  port: number;
  expectedDigest: string;
  activeRelease: string;
  candidateRelease: string | null;
  status: typeof readUnitStatusAsync;
  free: typeof portFree;
  run?: Exec;
}): Promise<{ archived: string }> {
  const { root, id, serviceRoot, logRoot, registerFile, units, port, expectedDigest } = options;
  if (!/^python-[a-f0-9]{32}$/.test(id)) throw new Error('Invalid Python archive identity');
  const source = path.join(root, id);
  const unit = path.join(serviceRoot, id);
  const logs = path.join(logRoot, id);
  const archive = path.join(root, '.retired');
  const destination = path.join(archive, id);
  const release = acquireStandaloneLifecycleLock(registerFile);
  try {
    privateDirectory(root);
    checkedDirectory(serviceRoot);
    checkedDirectory(logRoot);
    const projectProof = privateDirectory(source);
    const unitProof = privateDirectory(unit);
    const logProof = privateDirectory(logs);
    const record = units.verify(id);
    const registration = readRunitRegistry(registerFile).find((entry) => entry.name === id);
    if (
      !registration ||
      registration.target !== unit ||
      registration.runSha256 !== record.runDigest ||
      record.configDigest !== expectedDigest ||
      !absent(path.join(source, LOCK)) ||
      !absent(path.join(unit, LOCK)) ||
      !absent(path.join(unit, PYTHON_ARCHIVE_INTENT)) ||
      !absent(destination)
    )
      throw new Error('Python archive identity or pending operation unverified');
    const attestUnit = () => {
      if (
        JSON.stringify(units.verify(id)) !== JSON.stringify(record) ||
        !sameInode(unitProof, privateDirectory(unit)) ||
        !sameInode(logProof, privateDirectory(logs)) ||
        !absent(path.join(unit, 'python-session.jsonl')) ||
        !absent(path.join(unit, PYTHON_SWITCH_INTENT))
      )
        throw new Error('Python archive unit changed or has unresolved session');
    };
    const assertStopped = async () => {
      attestUnit();
      if (
        !(await options.status(unit, performance.now() + 2000))?.startsWith('down: ') ||
        !(await options.free(port))
      )
        throw new Error('Python archive requires stopped runit and free port');
      attestUnit();
    };
    await assertStopped();
    const fifoNames = ['supervise/ok', 'log/supervise/ok'];
    const proofs = fifoNames.map((name) => fifoProof(path.join(unit, name)));
    if (!fifoNames.every((name, i) => supervisorListening(path.join(unit, name), proofs[i]!)))
      throw new Error('Python runit supervisor identity not currently attested');
    if (absent(archive)) mkdirSync(archive, { mode: 0o700 });
    const archiveProof = privateDirectory(archive);
    if ([projectProof, unitProof, logProof].some((proof) => proof.dev !== archiveProof.dev))
      throw new Error('Python archive requires same-filesystem retention');

    mkdirSync(destination, { mode: 0o700 });
    const receipt = {
      schema: 1,
      id,
      port,
      activeRelease: options.activeRelease,
      candidateRelease: options.candidateRelease,
      registration,
      unit: record,
    };
    writeFileSync(path.join(destination, 'retirement.json'), JSON.stringify(receipt) + '\n', {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    writeFileSync(path.join(unit, PYTHON_ARCHIVE_INTENT), expectedDigest + '\n', {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    await assertStopped();
    // Unpublish first: runsvdir must not respawn the exiting supervisor.
    // The down marker and launch intent prohibit any new application session.
    const retiredUnit = path.join(destination, 'unit');
    moveOwned(unit, retiredUnit, unitProof);
    const exited = () =>
      fifoNames
        .map((name, i) => supervisorListening(path.join(retiredUnit, name), proofs[i]!))
        .every((listening) => !listening);
    if (!exited()) {
      const result = await (options.run ?? executeFixed)(
        path.join(PREFIX, 'bin/sv'),
        ['-w', '20', 'exit', retiredUnit],
        { timeout: 25000, maxBuffer: 12000 },
      );
      if (result.exit !== 0) throw new Error('Python runit supervisor exit refused');
    }
    if (!(await pollOwnedNode(async () => (exited() ? true : null), 20, 5000)))
      throw new Error('Python runit supervisor exit unverified');
    if (
      !absent(unit) ||
      !absent(path.join(retiredUnit, 'python-session.jsonl')) ||
      !(await options.free(port)) ||
      !exited()
    )
      throw new Error('Python archive stopped state changed');
    moveOwned(logs, path.join(destination, 'logs'), logProof);
    const registrations = readRunitRegistry(registerFile);
    if (
      JSON.stringify(registrations.find((entry) => entry.name === id)) !==
      JSON.stringify(registration)
    )
      throw new Error('Python archive registration changed');
    writeRunitRegistry(
      registerFile,
      registrations.filter((entry) => entry.name !== id),
    );
    if (
      readRunitRegistry(registerFile).some((entry) => entry.name === id) ||
      !absent(unit) ||
      !absent(logs) ||
      !(await options.free(port)) ||
      !exited()
    )
      throw new Error('Python archive detach readback failed');
    // Move the project LAST, only now releasing the catalog/port reservation.
    moveOwned(source, path.join(destination, 'project'), projectProof);
    writeFileSync(path.join(destination, 'complete.json'), JSON.stringify({ archived: id }) + '\n', {
      flag: 'wx',
      mode: 0o600,
      flush: true,
    });
    return { archived: id };
  } finally {
    release();
  }
}
