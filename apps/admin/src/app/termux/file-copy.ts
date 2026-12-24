export type FileEntry = { name: string; kind: "file" | "directory" | "link" | "other"; bytes: number }
type Listing = { path: string; entries: FileEntry[]; truncated: boolean }
type CopyItem = { name: string; bytes: number; source: string; destination: string }
export const maxCopyCount = 10

function validPath(value: string) {
  return value.length <= 1024 && value.split("/").length <= 32 &&
    value.split("/").every(part => part.length > 0 && part.length <= 255 &&
      part !== "." && part !== ".." && !part.includes("\\") && !part.includes("\0"))
}

export function canSelectCopy(entry: FileEntry) {
  return entry.kind === "file" && Number.isSafeInteger(entry.bytes) && entry.bytes >= 0 &&
    entry.bytes <= 1024 * 1024 && !entry.name.includes("/") && validPath(entry.name)
}

export function buildCopyPlan(folder: string, destination: string, entries: FileEntry[], names: string[]): CopyItem[] {
  if (!validPath(destination) || (folder && !validPath(folder)) || folder === destination)
    throw new Error("Choose a different existing destination directory in the same root.")
  if (!names.length || names.length > maxCopyCount || new Set(names.map(name => name.toLowerCase())).size !== names.length)
    throw new Error("Invalid copy selection.")
  return names.map(name => {
    const matches = entries.filter(entry => entry.name === name)
    const source = [folder, name].filter(Boolean).join("/")
    const target = destination + "/" + name
    if (matches.length !== 1 || !canSelectCopy(matches[0]!) || !validPath(source) || !validPath(target))
      throw new Error("Selected file is no longer eligible for copy.")
    return { name, bytes: matches[0]!.bytes, source, destination: target }
  })
}

export function checkCopyListings(plan: CopyItem[], folder: string, destination: string, source: Listing, target: Listing) {
  if (source.path !== folder || target.path !== destination || target.truncated)
    throw new Error("Directory could not be verified.")
  for (const item of plan) {
    const matches = source.entries.filter(entry => entry.name === item.name)
    if (matches.length !== 1 || !canSelectCopy(matches[0]!) || matches[0]!.bytes !== item.bytes ||
      target.entries.some(entry => entry.name.toLowerCase() === item.name.toLowerCase()))
      throw new Error("Copy source or destination changed.")
  }
}

/** Re-read the selected directory metadata before any copy; the existing API
 * remains the authority for path containment, file size and exclusive creation. */
export async function copyFiles(plan: CopyItem[], folder: string, destination: string,
  job: { stopped: boolean }, browse: (folder: string) => Promise<Listing>,
  copy: (item: CopyItem) => Promise<{ changed?: boolean }>) {
  try {
    const [source, target] = await Promise.all([browse(folder), browse(destination)])
    checkCopyListings(plan, folder, destination, source, target)
  } catch {
    return { remaining: plan.map(item => item.name), notice: "", error: "Source or destination changed or could not be verified. No files copied." }
  }
  const copied: string[] = []
  let uncertain: string | null = null
  for (const item of plan) {
    if (job.stopped) break
    try {
      const result = await copy(item)
      if (result?.changed !== true) throw new Error("Unconfirmed copy")
      copied.push(item.name)
    } catch { uncertain = item.name; break }
  }
  const notAttempted = plan.length - copied.length - (uncertain === null ? 0 : 1)
  return {
    remaining: plan.map(item => item.name).filter(name => !copied.includes(name)),
    notice: "Copied " + copied.length + "/" + plan.length + " files to " + destination +
      (copied.length ? ": " + copied.join(", ") : "") +
      (notAttempted ? ". Not attempted: " + notAttempted : "") + (job.stopped ? ". Copy stopped." : ""),
    error: uncertain === null ? "" : "Copy result unconfirmed: " + uncertain + ". Inspect the destination before retrying.",
  }
}
