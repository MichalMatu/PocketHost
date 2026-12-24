import {
  assetName,
  assertNoStaticPathConflicts,
  MAX_SITE_BYTES,
  MAX_SITE_FILES,
  MAX_SITE_FILE_BYTES,
} from './static-site-assets.ts';

export interface SiteBundleFile {
  name: string;
  bytes: Buffer;
}

export function safeName(input: string): string {
  try {
    return assetName(input);
  } catch {
    throw new RangeError('Unsafe or Unsupported uploaded file path');
  }
}

export function validateSiteBundle(files: ReadonlyArray<SiteBundleFile>): SiteBundleFile[] {
  if (!files.length || files.length > MAX_SITE_FILES)
    throw new RangeError('Site file count exceeded');
  const items = files.map(({ name, bytes }) => ({ name: safeName(name), bytes }));
  if (!items.some((item) => item.name === 'index.html')) {
    const first = items[0]?.name.split('/')[0];
    if (first && items.every((item) => item.name.startsWith(first + '/'))) {
      for (const item of items) item.name = safeName(item.name.slice(first.length + 1));
    }
  }
  const seen = new Set<string>();
  let total = 0;
  for (const item of items) {
    if (!Buffer.isBuffer(item.bytes) || item.bytes.length > MAX_SITE_FILE_BYTES)
      throw new RangeError('Site asset too large');
    total += item.bytes.length;
    if (total > MAX_SITE_BYTES) throw new RangeError('Total extracted site too large');
    const folded = item.name.toLowerCase();
    if (seen.has(folded)) throw new RangeError('Duplicate uploaded file path');
    seen.add(folded);
  }
  assertNoStaticPathConflicts(seen);
  if (!seen.has('index.html') || !items.find((item) => item.name === 'index.html')?.bytes.length)
    throw new RangeError('Site requires a nonempty root index.html');
  return items;
}
