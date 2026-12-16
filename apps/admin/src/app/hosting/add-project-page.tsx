import { useState } from "react"
import { FolderOpen, Globe2 } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"

import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

import { siteDetailPath } from "@/app/sites/site-route"
import { GitHubStaticImport, type StaticGitHubSelection } from "./github-static-import"
import { GitHubAccountPanel } from "@/app/settings/platform/github-account-panel"

export default function AddProjectPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  if (params.get("source") === "github") return <GitHubImportPage />
  return (
    <StandardPageLayout title="Add project">
      <div className="grid gap-4 md:grid-cols-2 md:auto-rows-fr">
        <Card>
          <CardHeader>
            <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Import from GitHub</h2></CardTitle>
            <CardDescription>Choose a repository. Review its settings before starting the project.</CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Button className={pageActionClass} onClick={() => navigate("/hosting/new?source=github")}>Choose repository</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle><h2 className="flex items-center gap-2"><Globe2 aria-hidden="true" />Static website</h2></CardTitle>
            <CardDescription>HTML, CSS and JavaScript. Create a starter or import a ZIP or folder.</CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Link to="/sites/new" className={buttonVariants({ className: pageActionClass })}>Add website</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Node.js application</h2></CardTitle>
            <CardDescription>Node.js and npm. Create a project, then load trusted source from GitHub, a ZIP or folder.</CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Link to="/projects/new" className={buttonVariants({ className: pageActionClass })}>Add application</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Python application</h2></CardTitle>
            <CardDescription>Python HTTP applications. Review trusted source and runtime requirements before deployment.</CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Button className={pageActionClass} onClick={() => navigate("/projects/new?runtime=python")}>Add Python application</Button>
          </CardContent>
        </Card>
      </div>
    </StandardPageLayout>
  )
}

function GitHubImportPage() {
  const navigate = useNavigate()
  const [staticSource, setStaticSource] = useState<StaticGitHubSelection | null>(null)
  return (
    <StandardPageLayout title="Import from GitHub">
      <Card>
        <CardHeader>
          <CardTitle><h2>{staticSource ? "Review static website" : "Choose repository"}</h2></CardTitle>
          <CardAction>
            <Button variant="outline" className={pageActionClass} onClick={() => navigate("/hosting/new")}>Add project</Button>
          </CardAction>
          <CardDescription>Choose a repository. Review its settings before starting the project.</CardDescription>
        </CardHeader>
        <CardContent>
          <div hidden={Boolean(staticSource)}>
            <GitHubAccountPanel refreshToken={0} onboarding autoLoadRepositories singleBranchShortcut autoAnalyzeProject onManageConnection={() => navigate("/github")}
              onSelectNode={selection => navigate("/projects/new", { state: selection })}
              onSelectPython={selection => navigate("/projects/new?runtime=python", { state: selection })}
              onSelectStatic={setStaticSource} />
          </div>
          {staticSource && <GitHubStaticImport source={staticSource} onBack={() => setStaticSource(null)}
            onCreated={(id, notice, warning) => navigate(siteDetailPath(id), { replace: true, state: { siteId: id, notice, warning } })} />}
        </CardContent>
      </Card>
    </StandardPageLayout>
  )
}
