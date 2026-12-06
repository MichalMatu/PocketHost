import { z } from "zod"

const selectionSchema = z.object({
  repository: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]{0,37}\/[A-Za-z0-9._-]{1,100}$/),
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  draftWithoutLock: z.literal(true).optional(),
  directory: z.string().max(512).refine(value => !value || value.split("/").every(part => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}$/.test(part))),
}).strict()

export type GitHubNodeSelection = z.infer<typeof selectionSchema>

export function readGitHubNodeSelection(state: unknown): GitHubNodeSelection | undefined {
  const result = selectionSchema.safeParse(state)
  return result.success ? result.data : undefined
}
