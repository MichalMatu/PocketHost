import { useCallback } from "react"
import { useHostingToast } from "./use-hosting-toast"

function legacyCopy() {
  try {
    return typeof document.execCommand === "function" && document.execCommand("copy")
  } catch {
    return false
  }
}

/** Copy only on user action. Keep the existing private HTTP and manual-copy paths. */
export function useClipboardToast() {
  const notify = useHostingToast()
  return useCallback(async (value: string, success: string, visible?: HTMLElement | null) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value)
        notify(success, "success")
        return
      }
    } catch { /* Older or private HTTP browser contexts may need selection. */ }

    if (visible?.isConnected) {
      if (visible instanceof HTMLInputElement && visible.value === value) {
        visible.focus()
        visible.select()
        if (legacyCopy()) notify(success, "success")
        else notify("Text selected. Copy it manually.", "warning")
        return
      }
      const selection = window.getSelection()
      if (selection && visible.textContent === value) {
        const range = document.createRange()
        range.selectNodeContents(visible)
        selection.removeAllRanges()
        selection.addRange(range)
        if (legacyCopy()) {
          selection.removeAllRanges()
          notify(success, "success")
        } else {
          notify("Text selected. Copy it manually.", "warning")
        }
        return
      }
    }

    const focused = document.activeElement
    const field = document.createElement("textarea")
    field.value = value
    field.readOnly = true
    field.tabIndex = -1
    field.className = "pointer-events-none fixed left-0 top-0 opacity-0"
    document.body.appendChild(field)
    let copied = false
    try {
      field.select()
      copied = legacyCopy()
    } finally {
      field.remove()
      if (focused instanceof HTMLElement && focused.isConnected) focused.focus({ preventScroll: true })
    }
    if (copied) notify(success, "success")
    else notify("Copy unavailable in this browser.", "warning")
  }, [notify])
}
