import { useCallback, useLayoutEffect, useState } from "react"

import { type MailcowAlias, fetchAliases } from "~mailcow"
import type { Settings } from "~settings"
import { useAliasCreation } from "~useAliasCreation"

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
          if (!cancelled)
            setError(
              error instanceof Error
                ? error
                : new Error("Failed to load aliases")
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

  return { aliases, setAliases, loading, error, ...creation }
}
