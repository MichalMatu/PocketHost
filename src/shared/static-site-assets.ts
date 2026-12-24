export const MAX_SITE_BYTES = 8 * 1024 * 1024;
export const MAX_SITE_FILES = 100;
export const MAX_SITE_FILE_BYTES = 2 * 1024 * 1024;

/** Shared asset-name validation for static ZIP import and active-release export. */
const ALLOWED_ASSETS = new Set([
  'html',
  'htm',
  'css',
  'js',
  'mjs',
  'json',
  'xml',
  'txt',
  'md',
  'yaml',
  'yml',
  'svg',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'gif',
  'ico',
  'woff',
  'woff2',
  'ttf',
  'otf',
  'wasm',
]);
export function assetName(name: unknown): string {
  if (
    typeof name !== 'string' ||
    name.length > 180 ||
    name.includes('\\') ||
    name.includes('\0') ||
    name.startsWith('/') ||
    /[?#:]/.test(name)
  )
    throw new RangeError('Unsafe asset path');
  const parts = name.split('/');
  const base = parts.at(-1) ?? '';
  const ext = base.split('.').at(-1)?.toLowerCase();
  const textTemplate = /\.(?:ya?ml\.dist|css\.sample)$/i.test(base) || base === 'VERSION';
  if (
    parts.length > 6 ||
    parts.some((x) => !x || x === '..' || x === '.' || x.startsWith('.')) ||
    !parts.every((x) => /^[\p{L}\p{N}_ ()@+-][\p{L}\p{N}_. ()@+-]*$/u.test(x)) ||
    !ext ||
    !(ALLOWED_ASSETS.has(ext) || textTemplate)
  )
    throw new RangeError('Asset path denied');
  return name;
}

/** Reject file/directory collisions before creating any release files. */
export function assertNoStaticPathConflicts(foldedNames: ReadonlySet<string>): void {
  for (const name of foldedNames) {
    const parts = name.split('/');
    for (let i = 1; i < parts.length; i++) {
      if (foldedNames.has(parts.slice(0, i).join('/')))
        throw new RangeError('Static file/directory path conflict');
    }
  }
}

/** CRC32 (ZIP / IEEE) shared by import integrity checks and export encoding. */
export function siteCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}
