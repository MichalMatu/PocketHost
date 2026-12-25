/** Session cookies are path-scoped, not port-scoped. The browser may only
 * receive them through the admitted admin origins; all owned hosted ingress
 * must remove this reserved name before forwarding, including Set-Cookie. */
export const PANEL_SESSION_COOKIE = 'pockethost_panel_session';
const SESSION = /^[a-f0-9]{64}$/;
const PATHS = ['/api/v1', '/terminal/'];

function name(part: string) {
  const end = part.indexOf('=');
  return end < 0 ? '' : part.slice(0, end).trim();
}

export function readPanelSessionCookie(header: unknown) {
  if (typeof header !== 'string') return null;
  const matches = header.split(';').filter((part) => name(part) === PANEL_SESSION_COOKIE);
  if (matches.length !== 1) return null;
  const match = matches[0];
  if (!match) return null;
  const value = match.slice(match.indexOf('=') + 1).trim();
  return SESSION.test(value) ? value : null;
}

export function withoutPanelSessionCookie(header: unknown) {
  if (typeof header !== 'string') return undefined;
  const kept = header
    .split(';')
    .filter((part) => name(part) !== PANEL_SESSION_COOKIE)
    .map((part) => part.trim())
    .filter(Boolean);
  return kept.length ? kept.join('; ') : undefined;
}

export function withoutPanelSetCookie(header: string | string[] | undefined) {
  if (!header) return undefined;
  const kept = (Array.isArray(header) ? header : [header]).filter(
    (part) => name(part) !== PANEL_SESSION_COOKIE,
  );
  return kept.length ? kept : undefined;
}

export function panelSessionCookies(token: string | null, secure = false) {
  if (token !== null && !SESSION.test(token)) throw new Error('Invalid session');
  return PATHS.map(
    (path) =>
      PANEL_SESSION_COOKIE +
      '=' +
      (token ?? '') +
      '; Path=' +
      path +
      '; HttpOnly; SameSite=Strict; Max-Age=' +
      (token === null ? '0' : '604800') +
      (secure ? '; Secure' : ''),
  );
}
