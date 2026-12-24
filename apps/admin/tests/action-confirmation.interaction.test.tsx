import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, expect, it, vi } from "vitest"
import userEvent from "@testing-library/user-event"
import { useActionConfirmation } from "@/components/action-confirmation"

afterEach(cleanup)

function Fixture({ scope = "one", enabled = true, typed = false, onWrite }: {
  scope?: string; enabled?: boolean; typed?: boolean; onWrite: (scope: string) => void
}) {
  const { confirm, dialog } = useActionConfirmation(scope, enabled)
  const run = async () => {
    if (await confirm({
      title: "Delete owned item",
      description: "Permanently remove " + scope,
      confirmLabel: "Delete",
      destructive: true,
      ...(typed ? { expectedText: scope } : {}),
    })) onWrite(scope)
  }
  return <><button onClick={() => void run()}>Request</button>{dialog}</>
}

it("cancels without a write and allows exactly one explicit decision", async () => {
  const write = vi.fn()
  const user = userEvent.setup()
  render(<Fixture onWrite={write} />)
  await user.click(screen.getByRole("button", { name: "Request" }))
  const dialog = await screen.findByRole("dialog", { name: "Delete owned item" })
  expect(within(dialog).getByText("Permanently remove one")).toBeTruthy()
  await user.click(within(dialog).getByRole("button", { name: "Cancel" }))
  expect(write).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Request" }))
  await user.keyboard("{Escape}")
  expect(write).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "Request" }))
  const confirm = within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" })
  await act(async () => { fireEvent.click(confirm); fireEvent.click(confirm) })
  expect(write.mock.calls).toEqual([["one"]])
})

it("requires the exact typed identity before destructive confirmation", async () => {
  const write = vi.fn()
  render(<Fixture typed onWrite={write} />)
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  const dialog = await screen.findByRole("dialog")
  const input = within(dialog).getByRole("textbox", { name: 'Type "one" to confirm' })
  const confirm = within(dialog).getByRole("button", { name: "Delete" }) as HTMLButtonElement
  expect(confirm.disabled).toBe(true)
  fireEvent.change(input, { target: { value: "One" } })
  expect(confirm.disabled).toBe(true)
  fireEvent.change(input, { target: { value: "one" } })
  expect(confirm.disabled).toBe(false)
  await act(async () => { fireEvent.click(confirm) })
  expect(write.mock.calls).toEqual([["one"]])
})

it("cancels stale decisions on target changes, lost eligibility and unmount", async () => {
  const write = vi.fn()
  const view = render(<Fixture onWrite={write} />)
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  await screen.findByRole("dialog")
  await act(async () => { view.rerender(<Fixture scope="two" onWrite={write} />) })
  expect(screen.queryByRole("dialog")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  await screen.findByRole("dialog")
  await act(async () => { view.rerender(<Fixture scope="two" enabled={false} onWrite={write} />) })
  expect(screen.queryByRole("dialog")).toBeNull()
  await act(async () => { view.rerender(<Fixture scope="two" onWrite={write} />) })
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  await screen.findByRole("dialog")
  await act(async () => { view.unmount() })
  expect(write).not.toHaveBeenCalled()
})

it("never reopens a cancelled decision when the scope or eligibility returns", async () => {
  const write = vi.fn()
  const view = render(<Fixture onWrite={write} />)
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  await screen.findByRole("dialog")
  view.rerender(<Fixture scope="two" onWrite={write} />)
  view.rerender(<Fixture onWrite={write} />)
  expect(screen.queryByRole("dialog")).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  await screen.findByRole("dialog")
  view.rerender(<Fixture enabled={false} onWrite={write} />)
  view.rerender(<Fixture onWrite={write} />)
  expect(screen.queryByRole("dialog")).toBeNull()
  expect(write).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Request" }))
  await act(async () => { fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" })) })
  expect(write.mock.calls).toEqual([["one"]])
})
