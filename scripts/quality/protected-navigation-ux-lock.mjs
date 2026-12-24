import { uxSourceSignals } from './ux-lock-source-signals.mjs';

const networkAccessEdits = {
  navigation: [
    ['      { title: "Settings", url: "/settings/network", icon: Settings },\n', ''],
    ['  Settings, ShieldCheck, Smartphone, Terminal,\n', '  ShieldCheck, Smartphone, Terminal,\n'],
  ],
  active: [
    ['{ isSettingsWorkspacePath, isTermuxWorkspacePath }', '{ isTermuxWorkspacePath }'],
    [
      '(url === "/settings/network" && isSettingsWorkspacePath(location.pathname))',
      '(url === "/security" && location.pathname === "/security/network")',
    ],
  ],
  routes: [
    [
      '  { path: "/settings/network", lazy: page(() => import("@/app/settings/network/page")) },\n',
      '',
    ],
    [
      '  { path: "/settings/appearance", lazy: page(() => import("@/app/settings/appearance/page")) },\n',
      '',
    ],
    [
      '  { path: "/security", lazy: page(() => import("@/app/security/page")) },',
      '  { path: "/security", lazy: page(() => import("@/app/security/page")) },\n  { path: "/security/network", lazy: page(() => import("@/app/settings/network/page")) },',
    ],
  ],
  workspace: [
    [
      'export const settingsWorkspaceItems = [\n  { label: "Network access", to: "/settings/network" },\n  { label: "Appearance", to: "/settings/appearance" },\n] as const\n\nexport function isSettingsWorkspacePath(path: string) {\n  return settingsWorkspaceItems.some(item => item.to === path)\n}',
      'export const securityWorkspaceItems = [\n  { label: "Access controls", to: "/security" },\n  { label: "Network access", to: "/security/network" },\n] as const',
    ],
  ],
};

export function approvedNetworkAccessMove(source, kind) {
  if (!source) return null;
  for (const [anchor, replacement] of networkAccessEdits[kind]) {
    if (source.split(anchor).length !== 2) return null;
    source = source.replace(anchor, replacement);
  }
  return source;
}

// Scoped 20 December presentation exception: one existing navigation projection.
// The two consumers may only apply these exact edits; the accepted LAN source stays intact.
export const protectedNavEdits = new Map([
  [
    'apps/admin/src/components/app-sidebar.tsx',
    [
      [
        'import { navGroups } from "@/config/navigation"\n',
        'import { navigationGroupsForEntry } from "@/config/navigation"\nimport { usePanelAuth } from "@/app/security/panel-auth-client"\nimport { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"\n',
      ],
      [
        '  const { isMobile, setOpenMobile, openMobile, state } = useSidebar()\n',
        '  const { isMobile, setOpenMobile, openMobile, state } = useSidebar()\n  const groups = navigationGroupsForEntry(isProtectedPanelEntry(usePanelAuth()?.status))\n',
      ],
      ['{navGroups.map(group =>', '{groups.map(group =>'],
    ],
  ],
  [
    'apps/admin/src/components/command-search.tsx',
    [
      [
        'import { navGroups } from "@/config/navigation"\n',
        'import { navigationGroupsForEntry } from "@/config/navigation"\nimport { usePanelAuth } from "@/app/security/panel-auth-client"\nimport { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"\n',
      ],
      [
        'const groups = navGroups.map(group => ({\n  label: group.label,\n  items: group.items.filter(item => item.url.startsWith("/")),\n})).filter(group => group.items.length > 0)\n\n',
        '',
      ],
      [
        '  const navigate = useNavigate()\n',
        '  const navigate = useNavigate()\n  const groups = navigationGroupsForEntry(isProtectedPanelEntry(usePanelAuth()?.status)).map(group => ({\n    label: group.label,\n    items: group.items.filter(item => item.url.startsWith("/")),\n  })).filter(group => group.items.length > 0)\n',
      ],
    ],
  ],
]);
export const protectedNavAppend =
  '\nconst protectedNavigationDestinations = new Set([\n  "/dashboard", "/sites", "/projects", "/projects?runtime=python",\n])\n\nexport function navigationGroupsForEntry(protectedEntry: boolean) {\n  if (!protectedEntry) return navGroups\n  return navGroups.map(group => ({\n    ...group,\n    items: group.items.filter(item => protectedNavigationDestinations.has(item.url)),\n  })).filter(group => group.items.length > 0)\n}\n';
export function approvedProtectedNavConsumer(source, file) {
  for (const [anchor, replacement] of protectedNavEdits.get(file)) {
    if (source.split(anchor).length !== 2) return null;
    source = source.replace(anchor, replacement);
  }
  return source;
}
export function hasNewProtectedNavSignal(file, before, actual) {
  const prior = uxSourceSignals(file, before);
  return [...uxSourceSignals(file, actual)].some(
    ([signal, count]) => count > (prior.get(signal) ?? 0),
  );
}
