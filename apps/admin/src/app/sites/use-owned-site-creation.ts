import * as React from "react"
import type { FleetSite } from "@/lib/site-fleet-schema"
import { verifyCreatedSiteReadback } from "./verify-created-site"
import {
  endpoint, mutate, encodeStaticFolder,
  StaticSiteInputRejected, validateStaticZipSelection, inspectInitialStaticZip,
} from "./site-client"
import { createStarterFiles, encodeStarterFiles, type StarterKind, type StarterFilename } from "./site-starter"

type SiteSource = "zip" | "folder" | "starter" | "empty"

type CreationOptions = {
  sitesCount: number
  loading: boolean
  error: string | null
  setSites: React.Dispatch<React.SetStateAction<FleetSite[]>>
  setError: React.Dispatch<React.SetStateAction<string | null>>
  onCreated?: (id: string, notice: string, warning: boolean, configure: boolean) => void
}

/** Owns the single-request Static Hosting create/import flow and its form state. */
export function useOwnedSiteCreation({
  sitesCount, loading, error, setSites, setError, onCreated,
}: CreationOptions) {
  const createInFlight = React.useRef(false)
  const [name, setName] = React.useState("")
  const [initialZip, setInitialZip] = React.useState<File | null>(null)
  const [initialFolder, setInitialFolder] = React.useState<File[]>([])
  const [source, setSource] = React.useState<SiteSource>("empty")
  const [starter, setStarter] = React.useState(() => ({ kind: "html" as StarterKind, files: createStarterFiles("html") }))
  const chooseStarter = (kind: StarterKind) => {
    if (createInFlight.current || loading) return
    setStarter({ kind, files: createStarterFiles(kind) })
    setInputError(null)
  }
  const editStarterFile = (name: StarterFilename, content: string) => {
    if (createInFlight.current || loading) return
    setStarter(current => ({
      ...current,
      files: current.files.map(file => file.name === name ? { ...file, content } : file),
    }))
    setInputError(null)
  }
  const initialZipInput = React.useRef<HTMLInputElement>(null)
  const initialFolderInput = React.useRef<HTMLInputElement>(null)
  const clearInitialZip = () => {
    setInitialZip(null)
    if (initialZipInput.current) initialZipInput.current.value = ""
  }
  const clearInitialFolder = () => {
    setInitialFolder([])
    if (initialFolderInput.current) initialFolderInput.current.value = ""
  }
  const [creating, setCreating] = React.useState(false)
  const [unconfirmed, setUnconfirmed] = React.useState(false)
  const unconfirmedRef = React.useRef(false)
  const requireCatalogCheck = () => {
    unconfirmedRef.current = true
    setUnconfirmed(true)
  }
  const resetAfterCatalog = () => {
    unconfirmedRef.current = false
    setUnconfirmed(false)
  }
  const [inputError, setInputError] = React.useState<string | null>(null)
  const [notice, setNotice] = React.useState<string | null>(null)

  const chooseSource = (next: SiteSource) => {
    if (creating || loading || createInFlight.current || next === source) return
    clearInitialZip()
    clearInitialFolder()
    setSource(next)
    setInputError(null)
    setNotice(null)
  }
  const sourceReady = source === "zip" ? initialZip !== null :
    source === "folder" ? initialFolder.length > 0 : true

  const createSite = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (createInFlight.current || unconfirmedRef.current || creating || loading || error !== null || sitesCount >= 8) return
    if (!sourceReady) {
      setInputError(source === "zip" ? "Choose a ZIP file." : "Choose a folder.")
      return
    }
    const firstRelease = source === "zip" ? initialZip : null
    const firstFolder = source === "folder" ? initialFolder : []
    const useStarter = source === "starter"
    const hasFirstFiles = source !== "empty"
    const startRequested = false // Wizard starts only after configuration review.
    let starterPayload: string | null = null
    if (useStarter) {
      try {
        starterPayload = encodeStarterFiles(starter.files)
      } catch (cause) {
        setInputError(cause instanceof StaticSiteInputRejected ? cause.message : "Could not prepare starter files.")
        setNotice(null)
        return
      }
    }
    if (firstRelease) {
      const invalid = validateStaticZipSelection(firstRelease)
      if (invalid) {
        setInputError(invalid)
        setNotice(null)
        return
      }
    }
    // A synchronous latch closes the gap before React commits the disabled button.
    createInFlight.current = true
    setCreating(true)
    setInputError(null)
    setNotice(null)
    try {
      if (firstRelease) {
        const structuralError = await inspectInitialStaticZip(firstRelease)
        if (structuralError) {
          setInputError(structuralError)
          return
        }
      }
      let created: FleetSite
      try {
        const folderPayload = firstFolder.length ? await encodeStaticFolder(firstFolder) : null
        const importEndpoint = endpoint + "/import?name=" + encodeURIComponent(name.trim()) +
          (startRequested ? "&start=1" : "")
        created = firstRelease
          ? await mutate(importEndpoint, "POST", firstRelease, "application/zip")
          : folderPayload !== null || starterPayload !== null
            ? await mutate(importEndpoint, "POST", folderPayload ?? starterPayload!, "application/json")
            : await mutate(endpoint + "/", "POST",
              JSON.stringify({ name: name.trim() }), "application/json")
      } catch (cause) {
        if (cause instanceof StaticSiteInputRejected) {
          setInputError(cause.message)
        } else {
          requireCatalogCheck()
          setSites([])
          setError(hasFirstFiles
            ? "Create and " + (firstRelease ? "ZIP " : firstFolder.length ? "folder " : "HTML ") +
              "import result unconfirmed. Check websites before trying again."
            : "Create result unconfirmed. Check websites before trying again.")
        }
        return
      }
      try {
        const observed = await verifyCreatedSiteReadback(created, name.trim(), hasFirstFiles, startRequested)
        setSites(observed)
        setName("")
        setInitialZip(null)
        setInitialFolder([])
        setSource("empty")
        setStarter({ kind: "html", files: createStarterFiles("html") })
        if (initialZipInput.current) initialZipInput.current.value = ""
        if (initialFolderInput.current) initialFolderInput.current.value = ""
        const opened = observed.find(site => site.id === created.id)
        const success = startRequested
          ? opened?.state === "running"
            ? 'Site "' + created.name + '" imported and running on the local network.'
            : 'Site "' + created.name + '" imported. Start was not confirmed. Open this site to check its status; do not import it again.'
          : hasFirstFiles
            ? 'Site "' + created.name + '" created and ' +
              (firstRelease ? "ZIP" : firstFolder.length ? "folder" : "starter HTML") +
              ' published as its first immutable release. Review configuration before starting.'
            : 'Site "' + created.name + '" created. Edit HTML to publish the first release.'
        setNotice(success)
        onCreated?.(created.id, success, startRequested && opened?.state !== "running", hasFirstFiles)
      } catch {
        requireCatalogCheck()
        setSites([])
        setError(hasFirstFiles
          ? 'Initial import was acknowledged, but its site/release could not be confirmed. Check websites before trying again.'
          : "Creation was acknowledged, but the new site's identity and stopped state could not be confirmed. Check websites before trying again.")
      }
    } finally {
      createInFlight.current = false
      setCreating(false)
    }
  }

  return {
    name, setName, initialZip, setInitialZip, initialFolder, setInitialFolder,
    source, chooseSource, sourceReady, starterKind: starter.kind, starterFiles: starter.files, chooseStarter, editStarterFile,
    initialZipInput, initialFolderInput, clearInitialZip, clearInitialFolder,
    creating, unconfirmed, resetAfterCatalog, inputError, setInputError, notice, setNotice, createSite,
  }
}
