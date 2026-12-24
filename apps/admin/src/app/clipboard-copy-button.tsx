import { Copy } from "lucide-react"
import type { MouseEventHandler } from "react"
import { Button } from "@/components/ui/button"

export function ClipboardCopyButton({ label, onClick, disabled }: {
  label: string
  onClick: MouseEventHandler<HTMLButtonElement>
  disabled?: boolean
}) {
  return <Button type="button" size="icon" variant="outline" className="shrink-0"
    aria-label={label} title={label} onClick={onClick} disabled={disabled}>
    <Copy aria-hidden="true" />
  </Button>
}
