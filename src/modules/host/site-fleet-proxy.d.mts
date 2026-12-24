export type HostedSiteTarget = { port: number; path: string };

export function lookupHostedSite(
  requestPath: string,
  options?: { root?: string },
): HostedSiteTarget | null;
