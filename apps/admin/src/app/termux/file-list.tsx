import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FileIcon, FileTextIcon, FolderIcon, LinkIcon, MoreHorizontalIcon, SquareCheckIcon, SquareIcon } from "lucide-react"
import { canSelectCopy, maxCopyCount, type FileEntry } from "./file-copy"
import { canPreviewZip } from "./zip-inventory"

type Props = {
  entries: FileEntry[]; folder: string; target: string; busy: boolean; activeMenu: string | null
  selected: string[]; onSelect: (name: string) => void; setActiveMenu: (name: string | null) => void
  onOpenDirectory: (path: string) => void; onRead: (name: string) => void; onChoose: (path: string) => void
  onExport: (name: string) => void
  onPreview: (entry: FileEntry) => void
  onTransfer: (operation: "copy" | "copy-tree" | "move", path: string) => void
  onDelete: (operation: "delete" | "delete-tree", path: string) => void
}

export function FileListRows({ entries, folder, target, busy, activeMenu, selected, onSelect, setActiveMenu,
  onOpenDirectory, onRead, onChoose, onExport, onPreview, onTransfer, onDelete }: Props) {
  return <>
    {entries.map(item => {
        const relative = [folder, item.name].filter(Boolean).join("/")
        const navigable = item.kind === "directory" || item.kind === "file"
        return <div key={item.name} className={"flex items-center gap-1 border-b px-1 py-0.5 last:border-b-0 " +
          (target === relative ? "bg-accent/60" : "hover:bg-accent/30")}
          onContextMenu={event => {
            if (!navigable || busy) return
            event.preventDefault()
            setActiveMenu(item.name)
          }}>
          {canSelectCopy(item) && <Button type="button" size="icon-lg" variant="ghost"
            aria-label={"Select " + item.name + " for copy or ZIP"} aria-pressed={selected.includes(item.name)}
            disabled={busy || (!selected.includes(item.name) && selected.length >= maxCopyCount)}
            onClick={() => onSelect(item.name)}>
            {selected.includes(item.name) ? <SquareCheckIcon aria-hidden="true" /> : <SquareIcon aria-hidden="true" />}
          </Button>}
          {navigable ? <button type="button" disabled={busy}
            aria-label={item.kind === "directory" ? "Open folder " + item.name : "Open file " + item.name}
            className="flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            onClick={() => item.kind === "directory" ? onOpenDirectory(relative) : onRead(item.name)}>
            {item.kind === "directory" ? <FolderIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> :
              <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
            <span className="break-all">{item.name}{item.kind === "file" ? " (" + item.bytes + " B)" : ""}</span>
          </button> :
            <div className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-sm text-muted-foreground">
              {item.kind === "link" ? <LinkIcon className="size-4 shrink-0" aria-hidden="true" /> :
                <FileIcon className="size-4 shrink-0" aria-hidden="true" />}
              <span className="break-all">{item.name} ({item.kind})</span>
            </div>}
          {navigable && <DropdownMenu open={activeMenu === item.name}
            onOpenChange={open => setActiveMenu(open ? item.name : null)}>
            <DropdownMenuTrigger type="button" disabled={busy}
              aria-label={"Actions for " + item.name}
              className="flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50">
              <MoreHorizontalIcon className="size-4" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {item.kind === "directory" && <DropdownMenuItem onClick={() => onChoose(relative)}>
                Select folder
              </DropdownMenuItem>}
              {canPreviewZip(item) && <DropdownMenuItem onClick={() => onPreview(item)}>Preview ZIP</DropdownMenuItem>}
              {item.kind === "file" && <DropdownMenuItem onClick={() => onExport(item.name)}>
                Download
              </DropdownMenuItem>}
              <DropdownMenuItem onClick={() => onTransfer(item.kind === "directory" ? "copy-tree" : "copy", relative)}>
                Copy to…
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onTransfer("move", relative)}>
                Move to…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() =>
                onDelete(item.kind === "directory" ? "delete-tree" : "delete", relative)}>
                {item.kind === "directory" ? "Delete folder tree" : "Delete file"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>}
        </div>
      })}
  </>
}
