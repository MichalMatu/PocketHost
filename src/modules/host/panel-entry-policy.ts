/** The transport is assigned by the trusted ingress, never by the browser. */
export type PanelEntry = 'local-device' | 'trusted-lan' | 'verified-remote' | 'untrusted';

export type PanelAccess = 'denied' | 'owner-session' | 'local-development';

/** Optional development access is confined to the on-device gateway. */
export function panelEntryAccess(
  entry: PanelEntry,
  localDevelopment: boolean,
  verifiedOwnerSession: boolean,
): PanelAccess {
  if (entry !== 'local-device' && entry !== 'trusted-lan' && entry !== 'verified-remote')
    return 'denied';
  if (verifiedOwnerSession) return 'owner-session';
  return entry === 'local-device' && localDevelopment ? 'local-development' : 'denied';
}
