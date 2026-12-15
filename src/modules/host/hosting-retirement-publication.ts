import type { QuickTunnelStatus } from './quick-tunnel-session.mjs';

export class RetirementPublicationConflict extends Error {}

/** Shared retirement admission. Caller holds the existing serialized mutation
 * scope; this never stops a tunnel or changes DNS. Runtime-specific stopped
 * state, ownership and revision checks remain mandatory. */
export async function requireRetirementUnpublished(
  id: string,
  hasNamed: (id: string) => boolean,
  readQuick: ((id: string) => QuickTunnelStatus | Promise<QuickTunnelStatus>) | null,
): Promise<void> {
  if (!/^(site|node|python)-[a-f0-9]{32}$/.test(id))
    throw new RangeError('Invalid hosting project identity');
  if (hasNamed(id))
    throw new RetirementPublicationConflict('Unpublish named domain before retiring the project');
  // Null is reserved for an explicitly disabled publication adapter.
  if (!readQuick) return;
  const status = await readQuick(id);
  if (
    status.siteId !== id ||
    !['stopped', 'failed'].includes(status.state) ||
    status.url !== null
  )
    throw new RetirementPublicationConflict('Unpublish before retiring the project');
  // Reobserve the named registry after the asynchronous Quick status read.
  if (hasNamed(id))
    throw new RetirementPublicationConflict('Unpublish named domain before retiring the project');
}
