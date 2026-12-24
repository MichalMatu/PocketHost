import type { FileEntry } from "./file-copy"
import type { Listing } from "./file-transport"

type ReadFolder = (path: string) => Promise<Listing>
const splitFile = (path: string) => {
  const parts = path.split("/")
  if (parts.some(part => !part || part === "." || part === ".." ||
      part.includes("\\") || part.includes("\0"))) throw new Error("Unverified path")
  return { name: parts.pop()!, parent: parts.join("/") }
}

export async function inspectMove(read: ReadFolder, source: string, destination: string,
  previous: FileEntry | undefined) {
  const from = splitFile(source)
  const to = splitFile(destination)
  const sourceRead = read(from.parent)
  const [before, after] = await Promise.all([sourceRead, from.parent === to.parent ? sourceRead : read(to.parent)])
  if (before.path !== from.parent || after.path !== to.parent || before.truncated || after.truncated)
    throw new Error("Incomplete directory listing")
  const visible = before.entries.find(entry => entry.name === from.name)
  const occupied = after.entries.some(entry => entry.name.toLowerCase() === to.name.toLowerCase())
  const sameEntry = previous && visible && previous.kind === visible.kind && previous.bytes === visible.bytes
  return {
    listing: before,
    retry: Boolean(sameEntry && !occupied),
    destinationOnly: !visible && occupied,
  }
}
