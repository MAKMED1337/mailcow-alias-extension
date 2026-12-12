import { useLayoutEffect, useRef, useState } from "react"

import { deleteAlias } from "~mailcow"
import { notifyMailcowError } from "~notifyMailcowError"

export function useAliasDeletion(
  host: string,
  ready: boolean,
  onDeleted: (address: string) => void
) {
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(new Set())
  const pending = useRef(new Set<string>())
  const generation = useRef(0)

  useLayoutEffect(() => {
    pending.current.clear()
    setDeleting(new Set())
    return () => {
      generation.current++
    }
  }, [host, ready])

  async function removeAlias(address: string) {
    if (!ready || pending.current.has(address)) return
    const requestGeneration = generation.current
    const isCurrentRequest = () => generation.current === requestGeneration
    pending.current.add(address)
    setDeleting(new Set(pending.current))
    try {
      await deleteAlias(host, address)
      if (isCurrentRequest()) onDeleted(address)
    } catch (error) {
      if (!isCurrentRequest()) return
      notifyMailcowError(
        error,
        host,
        "Error deleting alias",
        "Failed to delete alias"
      )
    } finally {
      if (isCurrentRequest()) {
        pending.current.delete(address)
        setDeleting(new Set(pending.current))
      }
    }
  }

  return { deleting, removeAlias }
}
