import type { NodeProjectController } from "../state/use-node-project-controller"

/** Scope feedback without replacing the controller's single-flight action gate. */
export function scopedNodeController<T extends NodeProjectController>(controller: T, scope: string): T {
  return {
    ...controller,
    action: fn => controller.action(fn, scope),
    setError: value => { controller.setFeedbackScope(scope); controller.setError(value) },
    setMessage: value => { controller.setFeedbackScope(scope); controller.setMessage(value) },
  }
}
