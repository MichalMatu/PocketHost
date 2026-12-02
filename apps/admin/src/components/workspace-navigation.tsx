import { Link } from "react-router-dom"
import { cn } from "cn"
import { tabsListVariants, tabsTriggerStyles } from "@/components/ui/tabs"

export const workspaceListClass = "w-full flex-wrap justify-start gap-1 group-data-horizontal/tabs:h-auto"
export const workspaceTriggerClass = "h-10 flex-none px-3"

/** Route navigation uses real links, with the same visual treatment as workspace tabs. */
export function WorkspaceNavigation({ label, items, active }: {
  label: string
  items: readonly { label: string; to: string }[]
  active: string
}) {
  return <nav aria-label={label} data-variant="default"
    className={cn(tabsListVariants(), workspaceListClass)}>
    {items.map(item => <Link key={item.to} to={item.to}
      aria-current={active === item.to ? "page" : undefined}
      data-active={active === item.to ? "" : undefined}
      className={cn(tabsTriggerStyles, workspaceTriggerClass)}>{item.label}</Link>)}
  </nav>
}

/** Same visual system as route links; controlled local sections retain their panel state. */
export function WorkspaceSectionNavigation<T extends string>({ label, items, active, onChange, idPrefix, panelId }: {
  label: string
  items: readonly { label: string; value: T }[]
  active: T
  onChange: (value: T) => void
  idPrefix: string
  panelId: string
}) {
  return <div role="tablist" aria-label={label} data-variant="default"
    className={cn(tabsListVariants(), workspaceListClass)}>
    {items.map((item, index) => <button type="button" role="tab" key={item.value}
      id={idPrefix + item.value} aria-controls={panelId}
      aria-selected={active === item.value} data-active={active === item.value ? "" : undefined}
      tabIndex={active === item.value ? 0 : -1}
      className={cn(tabsTriggerStyles, workspaceTriggerClass)}
      onClick={() => onChange(item.value)}
      onKeyDown={event => {
        if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return
        event.preventDefault()
        const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 :
          (index + (event.key === "ArrowRight" ? 1 : -1) + items.length) % items.length
        onChange(items[next].value)
        document.getElementById(idPrefix + items[next].value)?.focus()
      }}>{item.label}</button>)}
  </div>
}
