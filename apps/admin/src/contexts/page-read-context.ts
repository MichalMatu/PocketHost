import { createContext, useContext, useEffect } from "react"

type RegisterRead = () => () => void

/** Route-scoped foreground reads only; never infer reads from mutation locks. */
export const PageReadContext = createContext<RegisterRead | null>(null)

export function usePageReadRegistration() {
  return useContext(PageReadContext)
}

/** A pending child owns its registration until completion or unmount. */
export function usePageReadPending(pending: boolean) {
  const register = useContext(PageReadContext)
  useEffect(() => {
    if (pending && register) return register()
  }, [pending, register])
  return register !== null
}
