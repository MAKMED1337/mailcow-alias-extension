import { notifications } from "@mantine/notifications"
import { useLayoutEffect, useRef, useState } from "react"

import { MailcowSessionError, deleteAlias } from "~mailcow"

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
      if (error instanceof MailcowSessionError)
        chrome.tabs.create({ url: host })
      notifications.show({
        title: "Error deleting alias",
        message:
          error instanceof Error ? error.message : "Failed to delete alias",
        color: "red"
      })
    } finally {
      if (isCurrentRequest()) {
        pending.current.delete(address)
        setDeleting(new Set(pending.current))
      }
    }
  }

  return { deleting, removeAlias }
}
