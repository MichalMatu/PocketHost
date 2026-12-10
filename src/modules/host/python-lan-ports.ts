import { PYTHON_FIRST_PORT, PYTHON_PORT_COUNT } from './python-project-runtime.ts';

// Only the owned LAN listener session reports availability.
const listening = new Set<number>();

export function setPythonLanPort(port: number, active: boolean): void {
  if (
    !Number.isInteger(port) ||
    port < PYTHON_FIRST_PORT ||
    port >= PYTHON_FIRST_PORT + PYTHON_PORT_COUNT
  )
    throw new RangeError('Invalid Python LAN port');
  if (active) listening.add(port);
  else listening.delete(port);
}

export function pythonLanPort(port: number | null): number | null {
  return port !== null && listening.has(port) ? port : null;
}
