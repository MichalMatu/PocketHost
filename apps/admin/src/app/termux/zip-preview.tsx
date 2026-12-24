import * as React from "react"
import { Button } from "@/components/ui/button"
import { ContentLoading } from "@/components/content-loading"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { previewExport, type ZipInventory } from "./zip-inventory"

export type ZipPreviewRequest = { name: string; bytes: number; read: (signal: AbortSignal) => Promise<unknown> }

export function ZipPreview({ request, onClose }: { request: ZipPreviewRequest; onClose: () => void }) {
  const [inventory, setInventory] = React.useState<ZipInventory | null>(null)
  const [failed, setFailed] = React.useState(false)
  const closeRef = React.useRef<HTMLButtonElement>(null)
  React.useEffect(() => {
    const controller = new AbortController()
    void request.read(AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]))
      .then(value => {
        if (!controller.signal.aborted) setInventory(previewExport(value, request.name, request.bytes))
      }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [request])
  return <Dialog open onOpenChange={open => { if (!open) onClose() }}>
    <DialogContent showCloseButton={false} initialFocus={closeRef}>
      <DialogHeader>
        <DialogTitle>ZIP preview</DialogTitle>
        <DialogDescription className="break-all">{request.name} · Read-only metadata. File contents and CRC are not verified.</DialogDescription>
      </DialogHeader>
      {failed ? <p role="alert">Cannot preview this ZIP. It may have changed, exceed supported limits, or use unsupported metadata.</p> :
        inventory === null ? <ContentLoading label="Reading ZIP metadata…" rows={3} /> : <>
          <p role="status">{inventory.entries.length} entries · {inventory.declaredBytes} declared uncompressed bytes</p>
          <div className="max-h-48 overflow-auto rounded-md border" aria-label="ZIP entries">
            {inventory.entries.length === 0 ? <p className="p-3">Empty archive.</p> :
              <ul className="divide-y">{inventory.entries.map(entry => <li key={entry.name} className="p-2">
                <p className="break-all">{entry.name}</p>
                <p className="text-xs text-muted-foreground">{entry.directory ? "Directory" :
                  entry.expanded + " B declared · " + entry.compressed + " B compressed"}</p>
              </li>)}</ul>}
          </div>
        </>}
      <DialogFooter><Button ref={closeRef} variant="outline" onClick={onClose}>Close</Button></DialogFooter>
    </DialogContent>
  </Dialog>
}
