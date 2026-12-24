import { useId, useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { SshCopyCommand } from "./ssh-copy-command"

const systems = ["macOS", "Windows", "Linux"] as const
const posixPrepare = 'umask 077; mkdir -p "$HOME/.ssh" && { [ -e "$HOME/.ssh/id_ed25519_pockethost" ] || [ -e "$HOME/.ssh/id_ed25519_pockethost.pub" ] || ssh-keygen -t ed25519 -f "$HOME/.ssh/id_ed25519_pockethost" -C "PocketHost"; } && cat "$HOME/.ssh/id_ed25519_pockethost.pub"'
const windowsPrepare = 'New-Item -ItemType Directory -Force "$HOME/.ssh" | Out-Null; if (!(Test-Path "$HOME/.ssh/id_ed25519_pockethost") -and !(Test-Path "$HOME/.ssh/id_ed25519_pockethost.pub")) { ssh-keygen -t ed25519 -f "$HOME/.ssh/id_ed25519_pockethost" -C "PocketHost" }; Get-Content "$HOME/.ssh/id_ed25519_pockethost.pub"'
const termuxAdd = 'umask 077; mkdir -p "$HOME/.ssh" && chmod 700 "$HOME/.ssh" && touch "$HOME/.ssh/authorized_keys" && chmod 600 "$HOME/.ssh/authorized_keys" && printf \'\\n\' >> "$HOME/.ssh/authorized_keys" && cat >> "$HOME/.ssh/authorized_keys"'

export function SshConnectionGuide({ keyMode, command, children, start, status }: {
  keyMode: "shared" | "managed"
  command: string
  children?: (showSetup: () => void) => ReactNode
  start?: ReactNode
  status?: string
}) {
  const [open, setOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [system, setSystem] = useState<(typeof systems)[number]>("macOS")
  const id = useId()
  const windows = system === "Windows"
  const connect = command ? command.replace(/^ssh /, 'ssh -i "$HOME/.ssh/id_ed25519_pockethost" -o IdentitiesOnly=yes ') : ""
  return <Card className="min-w-0 xl:col-span-2">
    <CardHeader>
      <CardTitle><h2>Connect a computer</h2></CardTitle>
      <CardDescription>Add your computer’s public key once, then use it to connect.</CardDescription>
    </CardHeader>
    <CardContent className="space-y-3 text-sm">
      {status && <p className="font-medium">{status}</p>}
      {command && <SshCopyCommand key={command} command={command} />}
      <div className="flex flex-wrap items-center gap-2">
        {start}
        <Button type="button" variant="outline" aria-expanded={open} aria-controls={id} onClick={() => setOpen(value => !value)}>
          {open ? "Hide key setup" : children ? "Check or add a computer" : "Set up a new computer"}
        </Button>
      </div>
      <div id={id} hidden={!open}>
        {open && <div className="space-y-4">
          {children?.(() => setSetupOpen(true))}
          {children && <Button type="button" variant="outline" aria-expanded={setupOpen} onClick={() => setSetupOpen(value => !value)}>
            {setupOpen ? "Hide new key steps" : "Set up a new key"}
          </Button>}
          {(!children || setupOpen) && <>
          <div role="group" aria-label="Computer operating system" className="flex flex-wrap gap-2">
            {systems.map(item => <Button key={item} type="button" variant={system === item ? "secondary" : "outline"}
              aria-pressed={system === item} onClick={() => setSystem(item)}>{item}</Button>)}
          </div>
          <ol className="space-y-3">
            <li className="space-y-2">
              <h3 className="font-medium">1. Get your public key</h3>
              <p>Run this on your computer in {windows ? "PowerShell with OpenSSH Client" : "Terminal"}. Copy the output line starting with <code>ssh-ed25519</code>. Never share the file without <code>.pub</code>.</p>
              <SshCopyCommand key={system} command={windows ? windowsPrepare : posixPrepare} label="Copy key setup command" />
            </li>
            <li className="space-y-2">
              <h3 className="font-medium">2. Allow your computer on this device</h3>
              {keyMode === "shared" ? <>
                <p>Termux keys are active. Run this in Termux on the device hosting PocketHost, paste the public key line, press Enter, then Ctrl+D. Existing keys stay in place.</p>
                <SshCopyCommand command={termuxAdd} label="Copy Termux command" />
              </> : <p>PocketHost keys are active. Paste the public key under Public keys and choose Add key.</p>}
            </li>
            <li className="space-y-2">
              <h3 className="font-medium">3. Connect from your computer</h3>
              {connect ? <SshCopyCommand key={connect} command={connect} label="Copy connection with this key" />
                : <p>The connection command is available once the SSH listener is reachable.</p>}
            </li>
          </ol>
          </>}
          <p className="text-muted-foreground"><code>Permission denied (publickey)</code> means the server did not accept a key. Check that you added the public key to the active list.</p>
        </div>}
      </div>
    </CardContent>
  </Card>
}
