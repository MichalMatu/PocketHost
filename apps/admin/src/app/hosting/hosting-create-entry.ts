export const HOSTING_CHOOSER_PATH = "/hosting/new"
export const hostingChooserEntry = { fromHostingChooser: true } as const

export function cameFromHostingChooser(state: unknown): boolean {
  return typeof state === "object" && state !== null &&
    "fromHostingChooser" in state && state.fromHostingChooser === true
}
