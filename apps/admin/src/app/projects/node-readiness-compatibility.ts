import { NODE_ENTRY_SOURCE_BYTES } from "../../../../../src/shared/node-source-capacity.ts"
/** Offer a reviewable local-draft edit for one straightforward native HTTP handler.
 * No general parser or startup guarantee: ambiguous or already-integrated source is left untouched.
 */
export const readinessCompatibilityMarker = "// PocketHost local readiness compatibility"
export function suggestNodeReadinessSource(source: string): string | null {
  if (source.includes("/__pockethost/ready") || source.includes(readinessCompatibilityMarker)) return null
  const imports = [...source.matchAll(/^import\s+([A-Za-z_$][\w$]*)\s+from\s+['"]node:http['"]\s*;?\s*$/gm)]
  if (imports.length !== 1) return null
  const binding = imports[0][1]
  // Only a single direct, top-level createServer callback with two plain parameters.
  const calls = [...source.matchAll(/^const[ \t]+[A-Za-z_$][\w$]*[ \t]*=[ \t]*([A-Za-z_$][\w$]*)\.createServer\([ \t]*(?:async[ \t]+)?\([ \t]*([A-Za-z_$][\w$]*)[ \t]*,[ \t]*([A-Za-z_$][\w$]*)[ \t]*\)[ \t]*=>[ \t]*\{[ \t]*$/gm)]
  if (calls.length !== 1 || calls[0][1] !== binding || calls[0][2] === calls[0][3] ||
      [...source.matchAll(/\.createServer\s*\(/g)].length !== 1) return null
  const [whole, , request, response] = calls[0]
  const index = calls[0].index! + whole.length
  const newline = source.includes("\r\n") ? "\r\n" : "\n"
  const addition = [
    "",
    "  " + readinessCompatibilityMarker,
    "  if (" + request + ".method === 'GET' && " + request + ".url === '/__pockethost/ready' &&",
    "      " + request + ".socket.remoteAddress === '127.0.0.1' &&",
    "      /^[a-f0-9]{48}$/.test(process.env.POCKETHOST_READINESS_NONCE ?? '')) {",
    "    " + response + ".writeHead(200, { 'X-PocketHost-Ready': process.env.POCKETHOST_READINESS_NONCE, 'Cache-Control': 'no-store' })",
    "    " + response + ".end('ready')",
    "    return",
    "  }",
  ].join(newline)
  const adapted = source.slice(0, index) + addition + source.slice(index)
  return new TextEncoder().encode(adapted).length <= NODE_ENTRY_SOURCE_BYTES ? adapted : null
}
