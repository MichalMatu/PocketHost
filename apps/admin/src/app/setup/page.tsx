import * as React from "react"
import { StandardPageLayout } from "@/components/layouts/standard-page-layout"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"
import { AgentTransportPanel } from "@/app/local-agent/agent-transport-panel"

const steps = [
  "Create a new empty private repository on GitHub (no README, license or .gitignore). It will carry Local Agent tasks and results.",
  "Create a fine-grained token for that repository only: Contents Read and write, Metadata Read-only.",
  "Paste the token below, Connect, then Test connection.",
  "Choose the repository and Save & Start. Leave the optional write token empty when the connected token already has write access.",
  "Copy the AI pairing instructions and verify one real task result.",
]

export default function SetupPage() {
  const [refreshId, setRefreshId] = React.useState(0)
  return <StandardPageLayout title="Setup" onRefresh={() => setRefreshId(id => id + 1)}>
    <Card>
      <CardHeader><CardTitle><h2>Setup</h2></CardTitle>
        <CardDescription>From owner account to Local Agent control, one step at a time. You can leave and return; each step shows the real state.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {steps.map(step => <li key={step}>{step}</li>)}
        </ol>
        <p className="text-sm">
          Step 1: <a className="font-semibold underline" href="https://github.com/new?name=pockethost-agent&visibility=private" target="_blank" rel="noreferrer">Create private repository on GitHub</a>
        </p>
        <GitHubAccountPanel refreshToken={refreshId} />
        <AgentTransportPanel refreshToken={refreshId} onPaired={() => setRefreshId(id => id + 1)} onPrepared={() => {}} />
      </CardContent>
    </Card>
  </StandardPageLayout>
}
