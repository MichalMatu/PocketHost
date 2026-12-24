import { afterEach, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { OperationRecovery } from "../src/app/hosting/operation-recovery"

afterEach(cleanup)

it("focuses the next read-only action when focus has fallen off the page", () => {
  render(<OperationRecovery focusCheck onCheck={vi.fn()} />)
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Check application" }))
})

it("does not interrupt focus elsewhere when recovery appears", () => {
  const view = render(<div><button type="button">Another action</button></div>)
  const elsewhere = screen.getByRole("button", { name: "Another action" })
  elsewhere.focus()
  view.rerender(<div><button type="button">Another action</button><OperationRecovery focusCheck onCheck={vi.fn()} /></div>)
  expect(document.activeElement).toBe(elsewhere)
})

it("does not focus the check on a passive read error", () => {
  render(<OperationRecovery onCheck={vi.fn()} />)
  expect(document.activeElement).toBe(document.body)
})
