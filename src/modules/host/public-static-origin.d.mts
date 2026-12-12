import type { Server } from 'node:http';
import type { lookupHostedSite } from './site-fleet-proxy.mjs';

type StaticOriginOptions = { siteId: string; resolveSite?: typeof lookupHostedSite };

export function publicAssetPath(url: unknown): string | null;
export function createPublicStaticOrigin(options: StaticOriginOptions): Server;
export function startPublicStaticOrigin(options: StaticOriginOptions): Promise<Server>;
