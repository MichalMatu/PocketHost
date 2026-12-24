import * as React from "react"
import { Link } from "react-router-dom"
import { Logo } from "@/components/logo"
import { NavMain } from "@/components/nav-main"
import { navGroups } from "@/config/navigation"
import { SidebarScrollContext } from "@/contexts/sidebar-scroll"
import {
  Sidebar, SidebarContent, SidebarHeader, SidebarMenu,
  SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar"

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { isMobile, setOpenMobile, openMobile, state } = useSidebar()
  const scrollStore = React.useContext(SidebarScrollContext)
  const mode = isMobile ? "compact" : "desktop"
  const restoreScroll = React.useCallback((node: HTMLDivElement | null) => {
    if (node && scrollStore) node.scrollTop = scrollStore.read(mode)
  }, [scrollStore, mode])
  const rememberScroll = (node: HTMLDivElement) => {
    if (node.scrollHeight > node.clientHeight && (isMobile ? openMobile : state === "expanded")) {
      scrollStore?.save(mode, node.scrollTop)
    }
  }

  return (
    <Sidebar {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" render={<Link to="/dashboard" aria-label="PocketHost Dashboard" onClick={() => { if (isMobile) setOpenMobile(false) }} />}>
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Logo size={24} className="text-current" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-medium">PocketHost</span>
                <span className="truncate text-xs">Termux Management</span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent ref={restoreScroll}
        onScroll={event => rememberScroll(event.currentTarget)}
        onClickCapture={event => rememberScroll(event.currentTarget)}>
        {navGroups.filter(group => group.items.length !== 1 || group.items[0]?.url !== "/dashboard").map(group => <NavMain key={group.label} label={group.label} items={group.items} />)}
      </SidebarContent>
    </Sidebar>
  )
}
