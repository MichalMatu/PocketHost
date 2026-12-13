import {
  Activity, FolderOpen, GitBranch, Globe2,
  LayoutDashboard, ListTree, Plus,
  Settings, ShieldCheck, Smartphone, Terminal,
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
      { title: "Python applications", url: "/projects?runtime=python", icon: FolderOpen },
    ],
  },
  {
    label: "Management",
    items: [
      { title: "Services", url: "/services/runit", icon: ListTree },
      { title: "GitHub", url: "/github", icon: GitBranch },
      ...serviceWorkspaces.filter(({ kind }) => kind === "independent")
        .map(({ title, url, icon }) => ({ title, url, icon })),
      { title: "Android", url: "/shizuku", icon: Smartphone },
      { title: "Termux", url: "/packages", icon: Terminal },
      { title: "Security", url: "/security", icon: ShieldCheck },
      { title: "Settings", url: "/settings/platform", icon: Settings },
    ],
  },
]
