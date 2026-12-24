import type { ReactElement } from "react"
import { render, type RenderOptions } from "@testing-library/react"
import { Toaster } from "@/components/ui/toast"

/** Match App's existing global toast provider in feature-level tests. */
export function renderWithToast(ui: ReactElement, options?: RenderOptions) {
  const Wrapper = options?.wrapper
  return render(ui, {
    ...options,
    wrapper: ({ children }) => <Toaster>{Wrapper ? <Wrapper>{children}</Wrapper> : children}</Toaster>,
  })
}
