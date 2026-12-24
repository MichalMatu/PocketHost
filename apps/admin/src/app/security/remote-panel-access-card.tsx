import type { ReactNode } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { WorkspaceCard } from "@/components/project-workspace"
import { NamedPublicationAddressFields } from "@/app/sites/named-publication-address-fields"
import { previewPublicationAddress, type PublicationZone } from "@/app/sites/named-publication-address"

type RemoteAccessPhase = "off" | "enabling" | "checking" | "available" | "disabling" | "unconfirmed"
const phaseLabel: Record<RemoteAccessPhase, string> = {
  off: "Off",
  enabling: "Setting up remote access…",
  checking: "Checking public address…",
  available: "Available",
  disabling: "Disabling remote access…",
  unconfirmed: "Remote access not verified",
}

/** The local owner screen mounts this only after a real remote-access controller is installed. */
export function RemotePanelAccessCard({
  zones, zoneId, subdomain, setZoneId, setSubdomain, loading, domainsError, phase, verifiedAddress, enable, disable, publicationReady = true, domainAction,
}: {
  zones?: readonly PublicationZone[] | null; zoneId: string; subdomain: string
  setZoneId: (id: string) => void; setSubdomain: (value: string) => void
  loading: boolean; domainsError: unknown; phase: RemoteAccessPhase; verifiedAddress?: string
  publicationReady?: boolean; domainAction?: ReactNode
  enable: (selection: { zoneId: string; subdomain: string }) => void; disable: () => void
}) {
  const url = previewPublicationAddress(zones?.find(zone => zone.id === zoneId), subdomain, true)
  const verified = publicationReady && phase === "available" && url !== null && verifiedAddress === url
  const label = phase === "available" && !verified ? phaseLabel.unconfirmed : phaseLabel[phase]
  return <WorkspaceCard title="Remote access" description="Sign-in always required for remote access">
    <div className="grid gap-3">
      <NamedPublicationAddressFields prefix="panel-publication" zones={zones} selectedZoneId={zoneId} subdomain={subdomain} setZoneId={setZoneId} setSubdomain={setSubdomain}
        blocked={phase !== "off"} zonesPending={loading} zonesError={domainsError} required />
      <p role="status" className="text-sm">{label}</p>
      <div className="flex flex-wrap gap-2">
        {publicationReady && domainAction}
        {publicationReady && phase === "off" && <Button disabled={!url || loading || Boolean(domainsError)}
          onClick={() => { if (publicationReady && url && !loading && !domainsError) enable({ zoneId, subdomain: subdomain.toLowerCase() }) }}>Enable remote access</Button>}
        {verified && <a className={buttonVariants({ variant: "outline" })} href={url} target="_blank" rel="noopener noreferrer">Open remote panel</a>}
        {publicationReady && phase !== "off" && <Button variant="outline" disabled={phase === "enabling" || phase === "disabling"} onClick={disable}>Disable remote access</Button>}
      </div>
    </div>
  </WorkspaceCard>
}
