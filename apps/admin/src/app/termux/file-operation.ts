import type { Dispatch, SetStateAction } from "react"
import type { useActionConfirmation } from "@/components/action-confirmation"
import type { FileEntry } from "./file-copy"
import { inspectMove } from "./file-move"
import { browse, operate, FileDeleteRefused, type Root, type Listing } from "./file-transport"

type Operation = "mkdir" | "save" | "copy" | "copy-tree" | "move" | "delete" | "delete-tree"
export type PerformFileOperation = (operation: Operation, relative: string) => Promise<void>
type Options = {
  root: Root
  folder: string
  destination: string
  content: string
  busy: boolean
  listing: Listing | null
  currentLocation: { current: { root: Root; folder: string } }
  confirmation: Pick<ReturnType<typeof useActionConfirmation>, "confirm">
  unconfirmedMoves: Map<string, FileEntry | undefined>
  setUnconfirmedMoves: Dispatch<SetStateAction<Map<string, FileEntry | undefined>>>
  unconfirmedSaves: Map<string, string>
  setUnconfirmedSaves: Dispatch<SetStateAction<Map<string, string>>>
  setBusy: (busy: boolean) => void
  setError: (message: string) => void
  setNotice: (message: string) => void
  setListing: (listing: Listing) => void
  clearTransfer: () => void
}

export async function performFileOperation({
  root, folder, destination, content, busy, listing, currentLocation, confirmation,
  unconfirmedMoves, setUnconfirmedMoves, unconfirmedSaves, setUnconfirmedSaves,
  setBusy, setError, setNotice, setListing, clearTransfer,
}: Options, operation: Operation, relative: string): Promise<void> {
  const moveKey = (path: string) => JSON.stringify([root, path, destination])
  const checkMove = async (relative: string, previous: FileEntry | undefined) => {
    const key = moveKey(relative)
    try {
      const result = await inspectMove(path => browse(root, path), relative, destination, previous)
      if (currentLocation.current.root === root && currentLocation.current.folder === result.listing.path)
        setListing(result.listing)
      if (result.retry) {
        setUnconfirmedMoves(values => { const next = new Map(values); next.delete(key); return next })
        setError("Source is still listed and destination is free. You can confirm a new move.")
      } else {
        setError(result.destinationOnly
          ? "Source is no longer listed and the destination name exists. No move was retried."
          : "Move unconfirmed. The folder listings do not establish that it is safe to retry.")
      }
    } catch { setError("Move unconfirmed. Could not verify both folders; no move was retried.") }
  }

  const saveKey = JSON.stringify([root, relative])
  const checkSave = async (attempted: string) => {
    try {
      const current = await operate<{ content?: unknown }>({ name: "read", root, path: relative })
      if (typeof current?.content !== "string") throw new Error("Unverified file contents")
      if (current.content !== attempted) {
        setError("Saved text differs from your draft. Copy your draft if needed, then reopen the file to review its current text.")
        return
      }
      setUnconfirmedSaves(values => { const next = new Map(values); next.delete(saveKey); return next })
      setNotice("Saved text verified by reading the file.")
    } catch { setError("Save unconfirmed. Could not read the file; no save was retried.") }
  }

    if (busy || !relative) return
    const uncertainText = unconfirmedSaves.get(saveKey)
    if (operation === "save" && uncertainText !== undefined) {
      setBusy(true); setError(""); setNotice("")
      try { await checkSave(uncertainText) }
      finally { setBusy(false) }
      return
    }
    const uncertainKey = moveKey(relative)
    if (operation === "move" && unconfirmedMoves.has(uncertainKey)) {
      setBusy(true); setError("")
      try { await checkMove(relative, unconfirmedMoves.get(uncertainKey)) }
      finally { setBusy(false) }
      return
    }
    const label = operation === "mkdir" ? "Create directory" : operation === "save" ? "Save text" :
      operation === "delete-tree" ? "Delete folder tree" : operation === "delete" ? "Delete file" :
      operation === "move" ? "Move" : "Copy"
    const transfer = operation === "move" || operation === "copy" || operation === "copy-tree"
    if (!await confirmation.confirm({
      title: label,
      description: "Apply " + operation + " in " + root + ": " + relative + "?" +
        (transfer ? " Destination: " + root + "/" + destination : ""),
      confirmLabel: operation === "delete-tree" ? "Continue" : label,
      destructive: operation === "delete" || operation === "delete-tree",
    })) return
    if (operation === "delete-tree" && !await confirmation.confirm({
      title: "Permanently delete folder tree",
      description: "PERMANENTLY DELETE this entire directory tree? " + root + "/" + relative,
      confirmLabel: "Delete tree",
      destructive: true,
    })) return
    setBusy(true); setNotice(""); setError("")
    try {
      try {
        const result = await operate<{ changed?: boolean }>({ name: operation, root, path: relative,
          destination: operation === "move" || operation === "copy" || operation === "copy-tree" ? destination : undefined,
          content: operation === "save" ? content : undefined })
        if (result?.changed !== true) throw new Error("Unconfirmed change")
      } catch (failure) {
        if (failure instanceof FileDeleteRefused) {
          const message = failure.reason === "file-absent" ? "This item no longer exists." :
            "The folder is not empty. Review its contents before deleting."
          setError(message)
          try { setListing(await browse(root, folder)) }
          catch { setError(message + " Could not refresh the listing.") }
        } else if (operation === "move") {
          const previous = listing?.path === folder
            ? listing.entries.find(entry => [folder, entry.name].filter(Boolean).join("/") === relative) : undefined
          setUnconfirmedMoves(values => new Map(values).set(uncertainKey, previous))
          await checkMove(relative, previous)
        } else if (operation === "save") {
          setUnconfirmedSaves(values => new Map(values).set(saveKey, content))
          await checkSave(content)
        } else setError(operation + " result unconfirmed. Inspect the directory before retrying.")
        return
      }
      setNotice(operation + " completed")
      clearTransfer()
      try { setListing(await browse(root, folder)) }
      catch { setError("Change acknowledged; directory refresh failed.") }
    } finally { setBusy(false) }
}
