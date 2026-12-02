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
