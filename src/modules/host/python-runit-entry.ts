import { launchPythonRelease } from './python-release-launcher.ts';
import { readPythonUnitLaunch } from './python-runit-unit.ts';

async function main(): Promise<void> {
  const [file, digest] = process.argv.slice(2);
  if (!file || !digest || process.argv.length !== 4)
    throw new Error('Expected pinned Python runit launch specification');
  const { spec, marker } = readPythonUnitLaunch(file, digest);
  const controller = new AbortController();
  const onTerm = () => controller.abort();
  process.on('SIGTERM', onTerm);
  try {
    const result = await launchPythonRelease(spec, marker, controller.signal);
    process.exitCode = controller.signal.aborted ? 0 : (result.code ?? 1);
  } finally {
    process.off('SIGTERM', onTerm);
  }
}

main().catch(() => {
  console.error('Python runit launch failed or remains unverified');
  process.exitCode = 1;
});
