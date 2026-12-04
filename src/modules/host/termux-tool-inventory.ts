import { statSync } from 'node:fs';
import path from 'node:path';

const TERMUX_BIN = '/data/data/com.termux/files/usr/bin';

/** Only fixed, reviewed executables; no shell, arbitrary path or subprocess. */
export const H3_TOOLS = [
  { id: 'restic', executable: 'restic', purpose: 'backup' },
  { id: 'ttyd', executable: 'ttyd', purpose: 'terminal' },
  { id: 'cloudcmd', executable: 'cloudcmd', purpose: 'files' },
  { id: 'termux-api', executable: 'termux-battery-status', purpose: 'android' },
] as const;

export type ToolState = 'detected' | 'not-detected' | 'unavailable';

function fixedProbe(executable: string): ToolState {
  try {
    return statSync(path.join(TERMUX_BIN, executable)).isFile() ? 'detected' : 'not-detected';
  } catch (cause) {
    const code = (cause as { code?: unknown } | null)?.code;
    return code === 'ENOENT' ? 'not-detected' : 'unavailable';
  }
}

export function readTermuxToolInventory(
  probe: (fixedExecutable: string) => ToolState = fixedProbe,
): {
  version: 1;
  mode: 'read-only';
  tools: Array<{ id: string; purpose: string; state: ToolState }>;
} {
  return {
    version: 1,
    mode: 'read-only',
    tools: H3_TOOLS.map(({ id, executable, purpose }) => ({
      id,
      purpose,
      state: probe(executable),
    })),
  };
}

/** Fixed integration candidates, not an installed package or readiness claim. */
export const TERMUX_CAPABILITIES = [
  { id: 'nodejs', executable: 'node', package: 'nodejs', purpose: 'hosting' },
  { id: 'python', executable: 'python', package: 'python', purpose: 'hosting' },
  { id: 'php', executable: 'php', package: 'php', purpose: 'hosting' },
  { id: 'php-fpm', executable: 'php-fpm', package: 'php-fpm', purpose: 'hosting' },
  { id: 'postgresql', executable: 'postgres', package: 'postgresql', purpose: 'database' },
  { id: 'redis', executable: 'redis-server', package: 'redis', purpose: 'database' },
  { id: 'nginx', executable: 'nginx', package: 'nginx', purpose: 'network' },
  { id: 'cloudflared', executable: 'cloudflared', package: 'cloudflared', purpose: 'network' },
  { id: 'syncthing', executable: 'syncthing', package: 'syncthing', purpose: 'files' },
  { id: 'proot-distro', executable: 'proot-distro', package: 'proot-distro', purpose: 'linux' },
  { id: 'restic', executable: 'restic', package: 'restic', purpose: 'backup' },
  { id: 'ttyd', executable: 'ttyd', package: 'ttyd', purpose: 'terminal' },
  { id: 'cloudcmd', executable: 'cloudcmd', package: null, purpose: 'files' },
  {
    id: 'termux-api',
    executable: 'termux-battery-status',
    package: 'termux-api',
    purpose: 'android',
  },
] as const;

export function readTermuxCapabilityInventory(
  probe: (fixedExecutable: string) => ToolState = fixedProbe,
) {
  return {
    version: 1 as const,
    mode: 'read-only' as const,
    evidence: 'file-presence-only' as const,
    capabilities: TERMUX_CAPABILITIES.map(({ id, executable, package: candidate, purpose }) => ({
      id,
      packageCandidate: candidate,
      purpose,
      state: probe(executable),
      readiness: 'unverified' as const,
    })),
  };
}
