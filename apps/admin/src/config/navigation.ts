import {
  Activity, Bot, FolderOpen, Globe2,
  LayoutDashboard, ListTree, Plus,
  Settings, Smartphone, Terminal,
} from "lucide-react"
import { serviceWorkspaces } from "@/config/service-workspaces"

/** PocketHost operator navigation only; framework showcase pages are removed. */
export const navGroups = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      { title: "Monitoring", url: "/observability", icon: Activity },
    ],
  },
  {
    label: "Hosting",
    items: [
      { title: "Add project", url: "/hosting/new", icon: Plus },
      { title: "Static websites", url: "/sites", icon: Globe2 },
      { title: "Node.js applications", url: "/projects", icon: FolderOpen },
    ],
  },
  {
    label: "Services",
    items: [
      { title: "Runit services", url: "/services/runit", icon: ListTree },
    ],
  },
  {
    label: "Local Agent",
    items: serviceWorkspaces.filter(({ kind }) => kind === "independent")
      .map(({ title, url, icon }) => ({ title, url, icon })),
  },
  {
    label: "System & Tools",
    items: [
      { title: "Android & Shizuku", url: "/shizuku", icon: Smartphone },
      { title: "Termux", url: "/packages", icon: Terminal },
      { title: "Settings", url: "/settings/platform", icon: Settings },
    ],
  },
  {
    label: "Automation",
    items: [
      { title: "Agents & API", url: "/agents", icon: Bot },
    ],
  },
]
