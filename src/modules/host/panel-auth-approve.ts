import { fileURLToPath } from 'node:url';
import { productionPanelAccountDirectory } from './panel-auth-local.ts';
import { PanelAuth } from './panel-auth.ts';
import { PanelApproval } from './panel-auth-approval.ts';

const LIVE = '/data/data/com.termux/files/home/Projects/PocketHost-Standalone';

function main() {
  const [, , action, code] = process.argv;
  if (
    process.argv.length !== 4 ||
    (action !== 'setup' && action !== 'recover') ||
    typeof code !== 'string' ||
    !/^[a-f0-9]{64}$/.test(code) ||
    fileURLToPath(import.meta.url) !== LIVE + '/src/modules/host/panel-auth-approve.ts'
  )
    throw new Error('Invalid host approval request');
  const directory = productionPanelAccountDirectory();
  const auth = new PanelAuth(directory);
  const binding = auth.approvalBinding(action);
  if (!binding) throw new Error('Account state does not permit approval');
  new PanelApproval(directory).approve(action, code, binding);
  process.stdout.write('Browser account operation approved for 10 minutes. No account changed.\n');
}

try {
  main();
} catch {
  process.stderr.write('Host approval refused. No account operation authorized.\n');
  process.exitCode = 1;
}
