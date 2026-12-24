import { previewPublicGitHubNodeSource } from "../../../src/modules/host/node-github-source.ts"
import { githubAccount } from "../../../src/modules/host/github-account.ts"

/** Parse the exact preview contract; caller retains owner authorization. */
export async function reviewNodeGithubPreview(body: unknown) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new RangeError("Invalid GitHub source preview request")
  }
  const input = body as Record<string, unknown>
  const keys = Object.keys(input).sort().join(",")
  if (keys === "artifact,commit,directory,repository" && input.artifact === true)
    return { kind: "artifact", ...await githubAccount.reviewNodeArtifact(input.repository, input.commit, input.directory) }
  if (keys !== "repository" && keys !== "commit,directory,repository" &&
      !(keys === "commit,directory,draftWithoutLock,repository" && input.draftWithoutLock === true))
    throw new RangeError("Invalid GitHub source preview request")
  return keys === "repository"
    ? await previewPublicGitHubNodeSource(input.repository)
    : await githubAccount.previewNodeSource(input.repository, input.commit, input.directory, input.draftWithoutLock === true)
}
