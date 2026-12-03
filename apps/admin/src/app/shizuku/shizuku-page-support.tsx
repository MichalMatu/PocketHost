import { Search, ExternalLink } from "lucide-react"
import { useEffect } from "react"
import { useLocation, useSearchParams } from "react-router-dom"
import { RefreshStatus } from "@/components/refresh-status"
import { WorkspaceSectionNavigation } from "@/components/workspace-navigation"
import { Badge } from "@/components/ui/badge"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import type { ShizukuStatus } from "@/lib/shizuku-schema"
import type { AndroidSection } from "./shizuku-page-data"

const sections = [
  { value: "applications", label: "Apps & permissions" },
  { value: "processes", label: "Android processes" },
  { value: "services", label: "Android services" },
  { value: "phone-settings", label: "Phone settings" },
  { value: "shell", label: "Android shell" },
  { value: "diagnostics", label: "Diagnostics" },
] as const

/** Shared visual treatment for every Shizuku search field. */
export function SearchField({
  label, placeholder, value, onChange,
}: {
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  return <div className="relative min-w-0 flex-1">
    <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
    <Input aria-label={label} className="pl-9" placeholder={placeholder}
      value={value} onChange={event => onChange(event.target.value)} />
  </div>
}

export function LastSample({ observedAt }: { observedAt?: string }) {
  return <Badge variant="outline">
    {observedAt ? "Checked " + new Date(observedAt).toLocaleTimeString() : "No verified sample"}
  </Badge>
}

export function ShizukuNavigation({ section }: { section: AndroidSection }) {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  useEffect(() => {
    if (location.state?.androidTabFocus === section)
      document.getElementById("android-tab-" + section)?.focus()
  }, [location.key, location.state, section])
  return <WorkspaceSectionNavigation label="Android modules" items={sections} active={section}
    onChange={next => {
      if (next === section) return
      const query = new URLSearchParams(params)
      query.set("tab", next)
      setParams(query, { state: { androidTabFocus: next } })
    }} idPrefix="android-tab-" panelId="android-module-panel" />
}

export function ShizukuBridgeWarning({ status, reason, pending = false }: {
  status: ShizukuStatus | null
  reason: string
  pending?: boolean
}) {
  return <Card aria-busy={pending}>
            <CardHeader><CardTitle>{!status ? "Android bridge unavailable" : !status.connected ? "Connect Shizuku" : "Authorize Companion"}</CardTitle></CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <RefreshStatus pending={pending}>{reason}</RefreshStatus>
              <p>Check Shizuku and PocketHost Companion on the phone, authorize access, then use Refresh.</p>
              <span>
              <a className={buttonVariants({ variant: "link", className: "underline" })}
                href="https://shizuku.rikka.app/guide/setup/" target="_blank" rel="noreferrer">
                Setup guide <ExternalLink className="size-3" />
              </a>
              </span>
            </CardContent>
          </Card>
}
