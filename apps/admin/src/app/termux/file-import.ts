const maxUploadFile = 2 * 1024 * 1024
const maxUploadBatch = 8 * 1024 * 1024
const maxUploadCount = 10
export type UploadJob = { stopped: boolean; detached: boolean }

export function validateUploads(files: File[], folder: string, listing: { entries: { name: string }[] } | null): string | null {
  if (files.length > maxUploadCount) return "Maximum 10 files per import."
  const names = new Set<string>()
  let total = 0
  for (const file of files) {
    const name = file.name
    const relative = [folder, name].filter(Boolean).join("/")
    if (!name || name === "." || name === ".." || name.length > 255 ||
      name.includes("/") || name.includes("\\") || name.includes("\0") ||
      relative.length > 1024 || relative.split("/").length > 32)
      return "Invalid upload filename."
    const key = name.toLowerCase()
    if (names.has(key)) return "Duplicate filenames in import."
    names.add(key)
    if (listing?.entries.some(entry => entry.name === name)) return "Destination already exists: " + name
    if (file.size > maxUploadFile) return "Maximum file upload is 2 MiB."
    total += file.size
    if (total > maxUploadBatch) return "Maximum total import is 8 MiB."
  }
  return null
}

export async function encodeUpload(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error("File read failed"))
    reader.onabort = () => reject(new Error("File read canceled"))
    reader.onload = () => typeof reader.result === "string" && reader.result.includes(",")
      ? resolve(reader.result.slice(reader.result.indexOf(",") + 1))
      : reject(new Error("File data missing"))
    reader.readAsDataURL(file)
  })
}
