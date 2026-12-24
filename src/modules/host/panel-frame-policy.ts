import type { ServerResponse } from 'node:http';

const framePolicy = "frame-ancestors 'self'";

/** The admin shell and same-origin terminal frame retain their canonical
 * workflows. A separate policy intersects with any existing CSP. */
export function protectPanelFrame(response: ServerResponse): void {
  if (!response.hasHeader('X-Frame-Options')) response.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const existing = response.getHeader('Content-Security-Policy');
  const policies =
    existing === undefined ? [] : Array.isArray(existing) ? existing : [String(existing)];
  if (!policies.includes(framePolicy))
    response.setHeader('Content-Security-Policy', [...policies, framePolicy]);
}
