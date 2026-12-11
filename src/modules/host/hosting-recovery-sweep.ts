export type RecoveryInventory = {
  ids: () => readonly string[] | Promise<readonly string[]>;
  recover: (id: string) => Promise<boolean>;
};

/** Reuse the panel's existing LAN tick. No timer, process discovery, or public action here. */
export function createHostingRecoverySweep() {
  const sources = new Map<string, RecoveryInventory>();
  let busy = false;
  function register(key: string, source: RecoveryInventory): void {
    sources.set(key, source);
  }
  async function tick(canContinue: () => boolean): Promise<void> {
    if (busy || !canContinue()) return;
    busy = true;
    try {
      for (const source of sources.values()) {
        if (!canContinue()) return;
        let ids: readonly string[];
        try {
          ids = await source.ids();
        } catch {
          continue;
        }
        // Each existing inventory is bounded by its runtime's project limit.
        for (const id of ids) {
          if (!canContinue()) return;
          try {
            // At most one successful start per tick, serialized by the existing host lock.
            if (await source.recover(id)) return;
          } catch {
            // An ambiguous project must not block other owned projects.
          }
        }
      }
    } finally {
      busy = false;
    }
  }
  return { register, tick };
}

/** Shared only by the existing panel adapters, never by GET handlers. */
export const panelHostingRecovery = createHostingRecoverySweep();

export function registerPanelHostingRecovery(key: string, source: RecoveryInventory): void {
  if (process.env.POCKETHOST_LAN_AUTOSTART === '1') panelHostingRecovery.register(key, source);
}

