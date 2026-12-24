import { NavLink } from "react-router-dom"

export function HostingAccessNotice({ disabled = false }: { disabled?: boolean }) {
  return <p className="text-sm text-muted-foreground">
    {disabled ? "Manage hosting access in " : "Management locked · "}
    <NavLink className="underline" to="/security">Security</NavLink>.
  </p>
}
