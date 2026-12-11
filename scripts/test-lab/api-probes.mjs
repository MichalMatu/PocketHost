export const apis = {
  host: '/api/v1/host/snapshot',
  network: '/api/v1/network-access',
  sites: '/api/v1/sites',
  projects: '/api/v1/node-projects',
  python: '/api/v1/python-projects/',
};

export async function readDetailCatalog(request, origin, kind) {
  try {
    const response = await request.get(origin + apis[kind], {
      timeout: 8000,
      maxRedirects: 0,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok() || !response.headers()['content-type']?.startsWith('application/json'))
      return null;
    const bytes = await response.body();
    if (bytes.length > 128 * 1024) return null;
    return JSON.parse(bytes.toString('utf8'));
  } catch {
    return null;
  }
}

export async function probe(request, origin, name) {
  const start = Date.now();
  try {
    const response = await request.get(origin + apis[name], {
      timeout: 8000,
      maxRedirects: 0,
      headers: { Accept: 'application/json' },
    });
    const mime = String(response.headers()['content-type'] ?? '')
      .split(';')[0]
      .slice(0, 60);
    let jsonValid = false,
      shapeOK = false;
    try {
      const bytes = await response.body();
      if (bytes.length <= 128 * 1024 && mime === 'application/json') {
        const data = JSON.parse(bytes.toString('utf8'));
        jsonValid = data !== null && typeof data === 'object' && !Array.isArray(data);
        if (jsonValid) {
          if (name === 'host')
            shapeOK =
              data.version === 1 &&
              data.mode === 'read-only' &&
              data.platform === 'termux' &&
              !!data.runtime &&
              typeof data.runtime === 'object' &&
              Array.isArray(data.services);
          else if (name === 'network')
            shapeOK =
              data.version === 1 &&
              typeof data.enabled === 'boolean' &&
              Array.isArray(data.interfaces);
          else if (name === 'python') {
            const validMode = ['trusted-lan', 'protected'].includes(data.accessMode);
            shapeOK = Array.isArray(data.projects) && validMode;
          } else shapeOK = true;
        }
      }
    } catch {
      /* Invalid JSON never leaks body text or raw parse errors. */
    }
    return { name, status: response.status(), ms: Date.now() - start, mime, jsonValid, shapeOK };
  } catch {
    return { name, status: null, ms: Date.now() - start, error: 'GET unavailable' };
  }
}
