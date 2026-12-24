import { useContext, useState } from "react"
import { FolderOpen, Globe2 } from "lucide-react"
import { useLocation, useNavigate, useSearchParams } from "react-router-dom"

import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

import { hostingChooserEntry } from "./hosting-create-entry"
import { siteDetailPath } from "@/app/sites/site-route"
import { GITHUB_IMPORT_ROUTE, githubImportSetupState, readGitHubImportSetupState, githubImportSourceLink } from "./github-node-selection"
import { GitHubStaticImport, type StaticGitHubSelection } from "./github-static-import"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"
import { PanelAuthContext } from "@/app/security/panel-auth-client"
import { isProtectedPanelEntry } from "@/app/security/protected-panel-entry"

export default function AddProjectPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const protectedEntry = isProtectedPanelEntry(useContext(PanelAuthContext)?.status)
  if (params.get("source") === "github") return protectedEntry ? (
    <StandardPageLayout title="Import from GitHub">
      <Card>
        <CardHeader>
          <CardTitle><h2>Import from GitHub</h2></CardTitle>
          <CardAction><Button variant="outline" className={pageActionClass} onClick={() => navigate("/hosting/new")}>Add project</Button></CardAction>
        </CardHeader>
        <CardContent><p className="text-sm text-muted-foreground">Available only on the local network.</p></CardContent>
      </Card>
    </StandardPageLayout>
  ) : <GitHubImportPage />
  return (
    <StandardPageLayout title="Add project">
      <Card>
        <CardHeader>
          <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Import from GitHub</h2></CardTitle>
          <CardDescription>Already have a repository? Select it and PocketHost will suggest the hosting type. Nothing starts until you choose to deploy.</CardDescription>
        </CardHeader>
        <CardContent className="mt-auto">
          {protectedEntry
            ? <p className="text-sm text-muted-foreground">Available only on the local network.</p>
            : <Button className={pageActionClass} onClick={() => navigate(GITHUB_IMPORT_ROUTE)}>Choose repository</Button>}
        </CardContent>
      </Card>
      <div className="space-y-3">
        <p className="text-sm font-medium">Or choose the hosting type yourself</p>
        <section aria-label="Hosting types" className="grid gap-4 md:grid-cols-2 md:auto-rows-fr xl:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle><h2 className="flex items-center gap-2"><Globe2 aria-hidden="true" />Static website</h2></CardTitle>
              <CardDescription>HTML, CSS and browser JavaScript. Use a template, ZIP or folder.</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto">
              <Button variant="outline" className={pageActionClass} onClick={() => navigate("/sites/new", { state: hostingChooserEntry })}>Add website</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Node.js application</h2></CardTitle>
              <CardDescription>JavaScript server. Start with a draft, then add a ZIP, folder or GitHub source.</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto">
              <Button variant="outline" className={pageActionClass} onClick={() => navigate("/projects/new", { state: hostingChooserEntry })}>Add Node.js application</Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Python application</h2></CardTitle>
              <CardDescription>Python web server. Start with a draft, then review a GitHub source.</CardDescription>
            </CardHeader>
            <CardContent className="mt-auto">
              <Button variant="outline" className={pageActionClass} onClick={() => navigate("/projects/new?runtime=python", { state: hostingChooserEntry })}>Add Python application</Button>
            </CardContent>
          </Card>
        </section>
      </div>
    </StandardPageLayout>
  )
}

function GitHubImportPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const previous = readGitHubImportSetupState(location.state)
  const [staticSource, setStaticSource] = useState<StaticGitHubSelection | null>(null)
  return (
    <StandardPageLayout title="Import from GitHub">
      <div hidden={Boolean(staticSource)}>
        <GitHubAccountPanel sourcePickerBack={() => navigate("/hosting/new")} key={location.key} initialRepositoryLink={previous ? githubImportSourceLink(previous) : undefined} refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut autoAnalyzeProject onManageConnection={() => navigate("/github")}
              onSelectNode={selection => navigate("/projects/new", { state: githubImportSetupState(selection) })}
              onSelectPython={selection => navigate("/projects/new?runtime=python", { state: githubImportSetupState(selection) })}
              onSelectStatic={setStaticSource} />
      </div>
      {staticSource && <Card>
        <CardHeader>
          <CardTitle><h2>Review static website</h2></CardTitle>
          <CardAction><Button variant="outline" className={pageActionClass} onClick={() => navigate("/hosting/new")}>Add project</Button></CardAction>
        </CardHeader>
        <CardContent>
          <GitHubStaticImport source={staticSource} onBack={() => setStaticSource(null)}
            onCreated={(id, notice, warning) => navigate(siteDetailPath(id) + "?setup=1", { replace: true, state: { siteId: id, notice, warning } })} />
        </CardContent>
      </Card>}
    </StandardPageLayout>
  )
}
