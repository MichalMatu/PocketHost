import { useCallback, useEffect, useRef } from "react"
import { toast } from "@/components/ui/toast"

type Tone = "success" | "info" | "warning"

/** Route transient operation receipts to the existing global Toaster, not card content. */
export function useHostingToast(defaultTone: Tone = "info") {
  const active = useRef<string | null>(null)
  const notify = useCallback((message: string | null, tone: Tone = defaultTone) => {
    if (active.current) toast.close(active.current)
    active.current = message ? toast.add({ title: message, type: tone, timeout: 5000 }) : null
  }, [defaultTone])
  useEffect(() => () => {
    if (active.current) toast.close(active.current)
  }, [])
  return notify
}
