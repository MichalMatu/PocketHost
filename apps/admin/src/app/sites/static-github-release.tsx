import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { GitHubStaticImport, type StaticGitHubSelection } from "@/app/hosting/github-static-import"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"

export function StaticGitHubRelease({ siteName, disabled, onDeploy }: {
  siteName: string
  disabled: boolean
  onDeploy: (source: StaticGitHubSelection, digest: string) => void
}) {
  const navigate = useNavigate()
  const [source, setSource] = useState<StaticGitHubSelection | null>(null)
  return <>
      <div hidden={Boolean(source)}>
        <GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut
          onManageConnection={() => navigate("/github")} onSelectStatic={selection => { if (!disabled) setSource(selection) }} />
      </div>
      {source && <GitHubStaticImport source={source} onBack={() => setSource(null)}
        update={{ siteName, disabled, onDeploy: digest => onDeploy(source, digest) }} />}
  </>
}
