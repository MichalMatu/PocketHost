import { FIRST_PORT, PORT_COUNT } from './node-runit-records.ts';

// Only the existing owned LAN listener session registers or releases its ports.
const listening = new Set<number>();

export function setNodeLanPort(port: number, active: boolean): void {
  if (!Number.isInteger(port) || port < FIRST_PORT || port >= FIRST_PORT + PORT_COUNT)
    throw new RangeError('Invalid Node LAN port');
  if (active) listening.add(port);
  else listening.delete(port);
}

export function nodeLanPort(port: number | null): number | null {
  return port !== null && listening.has(port) ? port : null;
}
