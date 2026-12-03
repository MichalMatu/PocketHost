import {
  Activity, Bot, FolderOpen, Globe2, GitBranch,
  LayoutDashboard, ListTree, Network, Plus,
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
    ],
  },
  {
    label: "Automation",
    items: [
      { title: "Agents & API", url: "/agents", icon: Bot },
    ],
  },
  {
    label: "Settings",
    items: [
      { title: "Platform", url: "/settings/platform", icon: GitBranch },
      { title: "Network access", url: "/settings/network", icon: Network },
      { title: "Appearance", url: "/settings/appearance", icon: Settings },
    ],
  },
]
