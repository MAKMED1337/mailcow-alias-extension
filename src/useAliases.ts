import { notifications } from "@mantine/notifications"
import { useLayoutEffect, useRef, useState } from "react"

import {
  type MailcowAlias,
  MailcowSessionError,
  fetchAliases,
  generateAlias
} from "~mailcow"
import type { Settings } from "~settings"
import { buildWebsiteAliasOptions } from "~websiteAlias"

export function useAliases(settings: Settings, enabled: boolean) {
  const { host, aliasDomain } = settings
  const [aliases, setAliases] = useState<MailcowAlias[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const [note, setNote] = useState("")
  const [generating, setGenerating] = useState(false)
  const generation = useRef(0)
  const pending = useRef(false)

  useLayoutEffect(() => {
    const request = ++generation.current
    const current = () => generation.current === request
    pending.current = false
    setGenerating(false)
    setAliases([])
    setError(undefined)
    setLoading(enabled && !!host)
    if (enabled && host) {
      void fetchAliases(host)
        .then((aliases) => {
          if (current()) setAliases(aliases)
        })
        .catch((error: unknown) => {
          if (current())
            setError(
              error instanceof Error
                ? error
                : new Error("Failed to load aliases")
            )
        })
        .finally(() => {
          if (current()) setLoading(false)
        })
    }
    return () => {
      generation.current++
    }
  }, [host, enabled])

  async function createAlias(hostname: string | undefined) {
    if (
      !enabled ||
      !host ||
      !aliasDomain ||
      !hostname ||
      loading ||
      pending.current
    )
      return
    const request = generation.current
    const current = () => generation.current === request
    pending.current = true
    setGenerating(true)
    try {
      const alias = await generateAlias(
        host,
        buildWebsiteAliasOptions(settings, hostname, note)
      )
      if (!current()) return
      setAliases((aliases) => [alias, ...aliases])
      setNote("")
      try {
        await navigator.clipboard.writeText(alias.address)
        if (!current()) return
        notifications.show({
          title: "Alias created and copied",
          message: alias.address,
          color: "green"
        })
      } catch {
        if (!current()) return
        notifications.show({
          title: "Alias created, but copying failed",
          message: "You can copy the address from the alias list.",
          color: "yellow"
        })
      }
    } catch (error) {
      if (!current()) return
      notifications.show({
        title: "Could not create alias",
        message:
          error instanceof Error ? error.message : "Mailcow request failed",
        color: "red"
      })
      if (error instanceof MailcowSessionError)
        chrome.tabs.create({ url: host })
    } finally {
      if (current()) {
        pending.current = false
        setGenerating(false)
      }
    }
  }

  return {
    aliases,
    setAliases,
    loading,
    error,
    note,
    setNote,
    generating,
    createAlias
  }
}
