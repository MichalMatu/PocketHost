import { FolderOpen, Globe2 } from "lucide-react"
import { Link, useNavigate, useSearchParams } from "react-router-dom"

import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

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
            <CardDescription>Select a repository, branch and directory. Review project requirements before creating anything.</CardDescription>
          </CardHeader>
          <CardContent className="mt-auto">
            <Link to="/hosting/new?source=github" className={buttonVariants({ className: pageActionClass })}>Choose repository</Link>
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
  return (
    <StandardPageLayout title="Import from GitHub">
      <Card>
        <CardHeader>
          <CardTitle><h2>Choose repository</h2></CardTitle>
          <CardAction>
            <Link to="/hosting/new" className={buttonVariants({ variant: "outline", className: pageActionClass })}>Add project</Link>
          </CardAction>
          <CardDescription>Select a repository, branch and directory. Review project requirements before creating anything.</CardDescription>
        </CardHeader>
        <CardContent>
          <GitHubAccountPanel refreshToken={0} onboarding onManageConnection={() => navigate("/settings/platform")}
            onSelectNode={selection => navigate("/projects/new", { state: selection })}
            onSelectPython={selection => navigate("/projects/new?runtime=python", { state: selection })} />
        </CardContent>
      </Card>
    </StandardPageLayout>
  )
}
