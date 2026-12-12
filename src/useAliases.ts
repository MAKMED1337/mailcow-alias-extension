import { useCallback, useLayoutEffect, useState } from "react"

import { type MailcowAlias, MailcowSessionError, fetchAliases } from "~mailcow"
import type { Settings } from "~settings"
import { useAliasCreation } from "~useAliasCreation"
import { useAliasDeletion } from "~useAliasDeletion"

export function useAliases(settings: Settings, ready: boolean) {
  const [aliases, setAliases] = useState<MailcowAlias[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()

  useLayoutEffect(() => {
    let cancelled = false
    setAliases([])
    setError(undefined)
    setLoading(ready)
    if (ready) {
      void fetchAliases(settings.host)
        .then((aliases) => {
          if (!cancelled) setAliases(aliases)
        })
        .catch((error: unknown) => {
          if (cancelled) return
          if (error instanceof MailcowSessionError)
            chrome.tabs.create({ url: settings.host })
          setError(
            error instanceof Error ? error : new Error("Failed to load aliases")
          )
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }
    return () => {
      cancelled = true
    }
  }, [settings.host, ready])

  const addAlias = useCallback((alias: MailcowAlias) => {
    setAliases((aliases) => [alias, ...aliases])
  }, [])
  const creation = useAliasCreation(settings, ready, loading, addAlias)

  const removeFromList = useCallback((address: string) => {
    setAliases((aliases) =>
      aliases.filter((alias) => alias.address !== address)
    )
  }, [])
  const deletion = useAliasDeletion(settings.host, ready, removeFromList)

  return { aliases, loading, error, ...creation, ...deletion }
}
