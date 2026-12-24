import { afterEach, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { NodeProjectLogFeedback } from "@/app/projects/node-project-log-feedback"
import { ProjectLogOutput } from "@/components/project-log-output"
import { CodeTextarea } from "@/components/project-code-textarea"

afterEach(() => cleanup())

const raw = "2026-11-22_15:05:00.123456 [NODE] literal source entry"

it("distinguishes never checked from a confirmed empty log snapshot", () => {
  const props = { lines: [], loading: false, error: null, checked: false }
  const view = render(<NodeProjectLogFeedback {...props} />)
  expect(screen.queryByText(/No owned Node runtime log lines/)).toBeNull()
  view.rerender(<NodeProjectLogFeedback {...props} checked />)
  expect(screen.getByRole("status").textContent).toContain("No owned Node runtime log lines")
  expect(screen.queryByLabelText("Node runit logs")).toBeNull()
})

it("preserves source text and order and keeps same-project lines during loading and hides them after error", () => {
  const props = { lines: [raw, "second original line"], loading: false, error: null, checked: true }
  const view = render(<NodeProjectLogFeedback {...props} />)
  expect(screen.getByLabelText("Node runit logs").textContent).toBe(raw + "\nsecond original line")
  const output = screen.getByLabelText("Node runit logs")
  view.rerender(<NodeProjectLogFeedback {...props} loading />)
  expect(screen.getByText("Reading Node logs for selected project…").classList.contains("sr-only")).toBe(true)
  expect(screen.getByLabelText("Node runit logs")).toBe(output)
  view.rerender(<NodeProjectLogFeedback {...props} loading={false} error="Read failed" />)
  const feedback = screen.getByRole("alert")
  expect(feedback.textContent).toBe("Read failed")
  expect(feedback.classList.contains("text-destructive")).toBe(true)
  expect(feedback.getAttribute("aria-busy")).toBe("false")
  expect(screen.queryByLabelText("Node runit logs")).toBeNull()
})

it("keeps code and raw log text in shared bounded text surfaces", () => {
  const text = "<script>literal</script>\n" + "x".repeat(300)
  render(<>
    <CodeTextarea aria-label="Source" rows={8} defaultValue={text} disabled />
    <ProjectLogOutput label="Log output">{text}</ProjectLogOutput>
  </>)
  const editor = screen.getByLabelText("Source") as HTMLTextAreaElement
  const output = screen.getByLabelText("Log output")
  expect(editor.value).toBe(text)
  expect(editor.disabled).toBe(true)
  expect(editor.rows).toBe(8)
  expect(editor.getAttribute("data-slot")).toBe("textarea")
  expect(output.tagName).toBe("PRE")
  expect(output.textContent).toBe(text)
  expect(output.querySelector("script")).toBeNull()
  expect(output.classList.contains("[overflow-wrap:anywhere]")).toBe(true)
})
