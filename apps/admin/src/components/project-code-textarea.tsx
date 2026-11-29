import type { ComponentProps } from "react"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "cn"

/** Native text editing with consistent project source geometry. */
export function CodeTextarea({ className, ...props }: ComponentProps<"textarea">) {
  return <Textarea {...props} className={cn("field-sizing-fixed min-w-0 resize-y font-mono text-xs md:text-xs", className)} />
}
