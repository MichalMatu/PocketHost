import * as React from "react"
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { createMemoryRouter, Link, RouterProvider } from "react-router-dom"
import { expect, it, vi } from "vitest"

vi.mock("@/components/logo", () => ({ Logo: () => null }))
vi.mock("@/components/nav-main", () => ({
  NavMain: ({ items }: { items: { title: string; url: string }[] }) =>
    <>{items.map(item => <Link key={item.url} to={item.url}>{item.title}</Link>)}</>,
}))
vi.mock("@/components/ui/sidebar", () => {
  const Wrapper = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  return {
    useSidebar: () => ({ isMobile: false, state: "expanded", openMobile: false, setOpenMobile: vi.fn() }),
    Sidebar: Wrapper, SidebarHeader: Wrapper, SidebarMenu: Wrapper, SidebarMenuItem: Wrapper,
    SidebarMenuButton: Wrapper,
    SidebarContent: ({ children, ref, ...props }: React.ComponentProps<"div">) => <div
      data-testid="sidebar-scroll" ref={ref} {...props}>{children}</div>,
  }
})

import { AppSidebar } from "@/components/app-sidebar"
import { RootLayout } from "@/components/router/root-layout"
import { createSidebarScrollStore } from "@/contexts/sidebar-scroll"

function FirstPage() { return <><AppSidebar /><h1>First route</h1></> }
function SecondPage() { return <><AppSidebar /><h1>Second route</h1></> }

it("retains the scrolled sidebar through route remount and back navigation", async () => {
  const router = createMemoryRouter([{
    path: "/", element: <RootLayout />, children: [
      { path: "/dashboard", element: <FirstPage /> },
      { path: "/packages", element: <SecondPage /> },
    ],
  }], { initialEntries: ["/dashboard"] })
  render(<RouterProvider router={router} />)
  const before = screen.getByTestId("sidebar-scroll")
  Object.defineProperties(before, { scrollHeight: { value: 1000 }, clientHeight: { value: 400 } })
  before.scrollTop = 320
  fireEvent.scroll(before)
  fireEvent.click(screen.getByRole("link", { name: "Packages & Software" }))
  await screen.findByRole("heading", { name: "Second route" })
  const after = screen.getByTestId("sidebar-scroll")
  expect(after).not.toBe(before)
  expect(after.scrollTop).toBe(320)
  Object.defineProperties(after, { scrollHeight: { value: 1000 }, clientHeight: { value: 400 } })
  after.scrollTop = 480
  fireEvent.scroll(after)
  await act(async () => { await router.navigate(-1) })
  await waitFor(() => expect(screen.getByTestId("sidebar-scroll").scrollTop).toBe(480))
})

it("keeps desktop and drawer scroll positions independent and scoped to one router", () => {
  const store = createSidebarScrollStore()
  store.save("desktop", 320)
  store.save("compact", 80)
  expect(store.read("desktop")).toBe(320)
  expect(store.read("compact")).toBe(80)
  expect(createSidebarScrollStore().read("desktop")).toBe(0)
})
