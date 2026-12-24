import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { RefreshStatus } from "@/components/refresh-status"
import { previewPublicationAddress, validPublicationSubdomain, type PublicationZone } from "./named-publication-address"

export function NamedPublicationAddressFields({
  prefix, zones, selectedZoneId, subdomain, setZoneId, setSubdomain, blocked, zonesPending, zonesError, required = false,
}: {
  prefix: string; zones?: readonly PublicationZone[] | null; selectedZoneId: string; subdomain: string
  setZoneId: (id: string) => void; setSubdomain: (value: string) => void
  blocked: boolean; zonesPending: boolean; zonesError: unknown; required?: boolean
}) {
  const selectedZone = zones?.find(zone => zone.id === selectedZoneId)
  const valid = validPublicationSubdomain(subdomain, required)
  const preview = previewPublicationAddress(selectedZone, subdomain, required)
  return <>
    <div className="space-y-2">
      <label htmlFor={prefix + "-domain"}>Cloudflare domain</label>
      <Select value={selectedZoneId || null} onValueChange={value => setZoneId(value ?? "")} disabled={blocked || zonesPending || !zones?.length}>
        <SelectTrigger id={prefix + "-domain"} className="w-full"><SelectValue placeholder="Choose domain">{selectedZone?.name}</SelectValue></SelectTrigger>
        <SelectContent>{zones?.map(zone => <SelectItem value={zone.id} key={zone.id}>{zone.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
    <div className="space-y-2">
      <label htmlFor={prefix + "-subdomain"}>{required ? "Subdomain" : "Subdomain (optional)"}</label>
      <Input id={prefix + "-subdomain"} placeholder={required ? "For example, panel" : "Leave empty for root domain"} value={subdomain} onChange={event => setSubdomain(event.target.value)} maxLength={63} disabled={blocked} aria-invalid={!valid && subdomain !== ""} aria-required={required || undefined} />
    </div>
    <div className="min-w-0 space-y-1">
      <p className="text-xs text-muted-foreground">Public address</p>
      <p className="break-all text-sm">{preview ?? "Choose a domain and enter a valid subdomain."}</p>
    </div>
    {zonesPending && <RefreshStatus pageRead pending>Reading domains…</RefreshStatus>}
    {Boolean(zonesError) && <p className="text-sm text-muted-foreground">Domain inventory unavailable. Check Services → Cloudflare.</p>}
    {zones && !zones.length && <p className="text-sm text-muted-foreground">Configure an account with domains in Services → Cloudflare.</p>}
  </>
}
