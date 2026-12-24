import { expect, it } from "vitest"
import { navGroups } from "@/config/navigation"
import { routes } from "@/config/routes"

it("keeps all service destinations directly accessible without a landing route", () => {
  const items = navGroups.flatMap(group => group.items).filter(item => item.url.startsWith("/services"))
  expect(items.map(item => item.url)).toEqual([
    "/services/cloudflare",
  ])
  expect(routes.some(route => route.path === "/services")).toBe(false)
  expect(routes.some(route => route.path === "/services/autostart")).toBe(true)
  expect(items.some(item => item.url === "/services/autostart")).toBe(false)
  expect(routes.some(route => route.path === "/services/hosting")).toBe(true)
  expect(items.some(item => item.url === "/services/hosting")).toBe(false)
  expect(routes.some(route => route.path === "/services/health")).toBe(true)
  expect(items.some(item => item.url === "/services/health")).toBe(false)
  for (const path of ["/services/cloudflare", "/services/ssh", "/services/mqtt"]) {
    expect(routes.some(route => route.path === path)).toBe(true)
    expect(items.some(item => item.url === path)).toBe(path === "/services/cloudflare")
  }
  expect(items.every(item => routes.some(route => route.path === item.url))).toBe(true)
})
