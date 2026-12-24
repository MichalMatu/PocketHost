import { ClipboardCopyButton } from "@/app/clipboard-copy-button"
import { useClipboardToast } from "@/app/use-clipboard-toast"
import { useRef } from "react"

export function SshCopyCommand({ command, label = "Copy command" }: { command: string; label?: string }) {
  const text = useRef<HTMLElement>(null)
  const copy = useClipboardToast()
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border p-2">
    <code ref={text} className="min-w-0 break-all whitespace-pre-wrap">{command}</code>
    <ClipboardCopyButton label={label} onClick={() => void copy(command, "Command copied.", text.current)} />
  </div>
}
