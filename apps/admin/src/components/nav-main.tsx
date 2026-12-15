"use client"

import { ChevronRight, type LucideIcon } from "lucide-react"
import { Link, useLocation } from "react-router-dom"
import { isSettingsWorkspacePath, isTermuxWorkspacePath } from "@/config/management-workspaces"
import { diagnosticServices } from "@/config/service-workspaces"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"

export function NavMain({
  label,
  items,
}: {
  label: string
  items: {
    title: string
    url: string
    icon?: LucideIcon
    isActive?: boolean
    items?: {
      title: string
      url: string
      isActive?: boolean
    }[]
  }[]
}) {
  const location = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()
  const closeMobileMenu = () => { if (isMobile) setOpenMobile(false) }
  const pythonCatalog = location.pathname === "/projects" && new URLSearchParams(location.search).get("runtime") === "python"
  const activePage = (url: string) => url === "/projects?runtime=python" ? pythonCatalog : url === "/projects" && pythonCatalog ? false : location.pathname === url ||
    (url === "/services/cloudflare" && diagnosticServices.some(item => item.url === location.pathname)) ||
    (url === "/packages" && isTermuxWorkspacePath(location.pathname)) ||
    (url === "/settings/network" && isSettingsWorkspacePath(location.pathname)) ||
    (url === "/hosting/new" && ["/sites/new", "/projects/new"].includes(location.pathname)) ||
    ((url === "/projects" || url === "/sites") && location.pathname.startsWith(url + "/") &&
      location.pathname !== url + "/new")

  // Check if any subitem is active to determine if parent should be open
  const shouldBeOpen = (item: (typeof items)[0]) => {
    if (item.isActive) return true
    return (
      item.items?.some((subItem) => location.pathname === subItem.url) || false
    )
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarMenu>
        {items.map((item) => (
          <Collapsible
            key={item.title}
            defaultOpen={shouldBeOpen(item)}
            className="group/collapsible"
            render={<SidebarMenuItem />}
          >
            {item.items?.length ? (
              <>
                <CollapsibleTrigger
                  render={
                    <SidebarMenuButton
                      tooltip={item.title}
                      className="cursor-pointer"
                    />
                  }
                >
                  {item.icon && <item.icon />}
                  <span>{item.title}</span>
                  <ChevronRight className="ml-auto transition-transform duration-200 group-data-open/collapsible:rotate-90" />
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarMenuSub>
                    {item.items?.map((subItem) => (
                      <SidebarMenuSubItem key={subItem.title}>
                        <SidebarMenuSubButton
                          className="cursor-pointer"
                          isActive={location.pathname === subItem.url}
                          render={
                            <Link
                              to={subItem.url}
                              aria-current={location.pathname === subItem.url ? "page" : undefined}
                              onClick={closeMobileMenu}
                              target={
                                item.title === "Auth Pages" ||
                                item.title === "Errors"
                                  ? "_blank"
                                  : undefined
                              }
                              rel={
                                item.title === "Auth Pages" ||
                                item.title === "Errors"
                                  ? "noopener noreferrer"
                                  : undefined
                              }
                            />
                          }
                        >
                          <span>{subItem.title}</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                </CollapsibleContent>
              </>
            ) : (
              <SidebarMenuButton
                tooltip={item.title}
                className="cursor-pointer"
                isActive={activePage(item.url)}
                render={<Link to={item.url} aria-current={activePage(item.url) ? "page" : undefined} onClick={closeMobileMenu} />}
              >
                {item.icon && <item.icon />}
                <span>{item.title}</span>
              </SidebarMenuButton>
            )}
          </Collapsible>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}
