import { pathToFileURL } from 'node:url';
import { launchPythonRelease } from './python-release-launcher.ts';
import { readPythonUnitLaunch } from './python-runit-unit.ts';

export async function runPythonRunitEntry(
  args: readonly string[],
  launch: typeof launchPythonRelease = launchPythonRelease,
): Promise<number> {
  const [file, digest] = args;
  if (!file || !digest || args.length !== 2)
    throw new Error('Expected pinned Python runit launch specification');
  const { spec, marker } = readPythonUnitLaunch(file, digest);
  const controller = new AbortController();
  const onTerm = () => controller.abort();
  process.on('SIGTERM', onTerm);
  try {
    const result = await launch(spec, marker, controller.signal);
    return controller.signal.aborted ? 0 : (result.code ?? 1);
  } finally {
    process.off('SIGTERM', onTerm);
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  runPythonRunitEntry(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      console.error('Python runit launch failed or remains unverified');
      process.exitCode = 1;
    });
}
