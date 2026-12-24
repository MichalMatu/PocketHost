/** Decode an already bounded export; size, identity and limits belong to the caller. */
export function decodeArchiveExportBytes(base64: string, expectedBytes: number, invalid: () => never) {
  const decoded = atob(base64)
  if (decoded.length !== expectedBytes || btoa(decoded) !== base64) invalid()
  return Uint8Array.from(decoded, char => char.charCodeAt(0))
}
