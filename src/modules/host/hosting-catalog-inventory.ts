/** Read-only partial catalog; never an authority for mutation, port reservation,
 * backup inventory or a proof that a missing item was deleted.
 */
export function inspectHostingCatalog<T>(ids: readonly string[], inspect: (id: string) => T) {
  const items: T[] = [];
  const unavailable: { id: string; reason: 'metadata-unverified' }[] = [];
  for (const id of ids) {
    try {
      items.push(inspect(id));
    } catch {
      unavailable.push({ id, reason: 'metadata-unverified' });
    }
  }
  return { items, unavailable, installedCount: ids.length };
}

/** A diagnostic is not a successful listing or deletion witness. Expose only
 * metadata counts and exact unavailable IDs, never raw file contents or errors.
 */
export function hostingCatalogReadFailure(
  fallback: string,
  inspect?: () => ReturnType<typeof inspectHostingCatalog<unknown>>,
) {
  try {
    const inventory = inspect?.();
    if (inventory?.unavailable.length) {
      return {
        error: 'hosting-catalog-incomplete',
        inventory: {
          installedCount: inventory.installedCount,
          metadataVerifiedCount: inventory.items.length,
          unavailable: inventory.unavailable,
        },
      };
    }
  } catch {
    /* The original read already failed; do not guess an inventory. */
  }
  return { error: fallback };
}
