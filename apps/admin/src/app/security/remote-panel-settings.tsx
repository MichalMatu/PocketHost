import { ClipboardCopyButton } from "@/app/clipboard-copy-button"
import { useClipboardToast } from "@/app/use-clipboard-toast"
import { useRef } from "react"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldLabel } from "@/components/ui/field"
import { WorkspaceCard } from "@/components/project-workspace"
import { usePanelAuth } from "./panel-auth-client"

const pilotHost = "panel.dlugostoi.pl"
const pilotAddress = "https://" + pilotHost

export function RemotePanelSettings() {
  const panel = usePanelAuth()?.status
  const address = useRef<HTMLInputElement>(null)
  const copyToClipboard = useClipboardToast()
  if (panel?.authenticated !== true || ("entry" in panel && panel.entry === "remote")) return null

  async function copyAddress() {
    await copyToClipboard(pilotAddress, "Address copied.", address.current)
  }

  return <WorkspaceCard title="Remote access" description="Setup required · Sign-in always required for remote access."
    action={<a className={buttonVariants({ variant: "outline" })} href="https://dash.cloudflare.com/" target="_blank" rel="noopener noreferrer">Open Cloudflare</a>}>
    <div className="grid gap-3">
      <Field>
        <FieldLabel htmlFor="remote-panel-address">Panel address</FieldLabel>
        <div className="flex items-center gap-2">
          <Input id="remote-panel-address" ref={address} value={pilotAddress} readOnly />
          <ClipboardCopyButton label="Copy panel address" onClick={() => void copyAddress()} />
        </div>
      </Field>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>In <strong>Zero Trust → Access → Applications</strong>, add a <strong>Self-hosted</strong> app for <strong>{pilotHost}</strong>. Name it <strong>PocketHost {pilotHost} owner pilot</strong>.</li>
        <li>Use the existing Cloudflare sign-in method. Add an <strong>Allow</strong> policy named <strong>PocketHost owner only</strong> for your email address only.</li>
        <li>Save the app, then tell us it is ready to verify. Leave DNS and tunnels unchanged.</li>
      </ol>
      <div>
        <a className={buttonVariants({ variant: "ghost" })} href="https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/" target="_blank" rel="noopener noreferrer">Cloudflare guide</a>
      </div>
    </div>
  </WorkspaceCard>
}
