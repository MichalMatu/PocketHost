import { expect, it } from "vitest"
import { readGitHubNodeSelection } from "@/app/hosting/github-node-selection"

const selection = { repository: "fixture/private", commit: "a".repeat(40), directory: "ops" }

it("retains the pinned GitHub selection without credentials or arbitrary refs", () => {
  expect(readGitHubNodeSelection(selection)).toEqual(selection)
  expect(readGitHubNodeSelection({ ...selection, directory: "" })).toBeTruthy()
  expect(readGitHubNodeSelection({ ...selection, commit: "main" })).toBeUndefined()
  expect(readGitHubNodeSelection({ ...selection, directory: "../ops" })).toBeUndefined()
  expect(readGitHubNodeSelection({ ...selection, token: "fixture" })).toBeUndefined()
  expect(readGitHubNodeSelection(null)).toBeUndefined()
})
