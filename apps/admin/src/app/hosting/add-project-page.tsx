import { FolderOpen, Globe2 } from "lucide-react"
import { Link } from "react-router-dom"

import { StandardPageLayout, pageActionClass } from "@/components/layouts/standard-page-layout"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

export default function AddProjectPage() {
  return (
    <StandardPageLayout title="Add project">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle><h2 className="flex items-center gap-2"><Globe2 aria-hidden="true" />Static website</h2></CardTitle>
            <CardDescription>HTML, CSS and JavaScript. Create a starter or import a ZIP or folder.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/sites/new" className={buttonVariants({ className: pageActionClass })}>Add website</Link>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle><h2 className="flex items-center gap-2"><FolderOpen aria-hidden="true" />Node.js application</h2></CardTitle>
            <CardDescription>Node.js and npm. Create a project, then import trusted application source.</CardDescription>
          </CardHeader>
          <CardContent>
            <Link to="/projects/new" className={buttonVariants({ className: pageActionClass })}>Add application</Link>
          </CardContent>
        </Card>
      </div>
    </StandardPageLayout>
  )
}
