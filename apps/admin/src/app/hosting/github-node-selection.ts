import { z } from "zod"

const selectionSchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,37}\/[A-Za-z0-9._-]{1,100}$/),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  draftWithoutLock: z.literal(true).optional(),
  artifactOnly: z.literal(true).optional(),
  directory: z.string().max(512).refine(value => !value || value.split("/").every(part => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}$/.test(part))),
}).strict()

export type GitHubNodeSelection = z.infer<typeof selectionSchema>

export function readGitHubNodeSelection(state: unknown): GitHubNodeSelection | undefined {
  const result = selectionSchema.safeParse(state)
  return result.success ? result.data : undefined
}

const importSelectionSchema = selectionSchema.extend({
  directory: z.string().max(512).refine(value => !value || value.split("/").every(part =>
    /^[A-Za-z0-9._-]{1,80}$/.test(part) && part !== "." && part !== "..")),
})

export const GITHUB_IMPORT_ROUTE = "/hosting/new?source=github"

export function githubImportSetupState(selection: GitHubNodeSelection) {
  return { githubImportSelection: selection }
}

export function readGitHubImportSetupState(state: unknown) {
  if (typeof state !== "object" || state === null || !("githubImportSelection" in state)) return undefined
  const result = importSelectionSchema.safeParse(state.githubImportSelection)
  return result.success ? result.data : undefined
}

export function githubImportSourceLink(selection: GitHubNodeSelection): string {
  const { repository, commit, directory } = selection
  return "https://github.com/" + repository + "/tree/" + commit + (directory ? "/" + directory : "")
}
