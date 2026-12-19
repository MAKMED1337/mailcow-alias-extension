import { Alert, Button, Text } from "@mantine/core"
import { useEffect, useState } from "react"

import { CodeFinder } from "~Components/CodeFinder"
import type { InsertionTarget } from "~loginCodes"
import { type MailcowAlias, MailcowSessionError, fetchAliases } from "~mailcow"
import { normalizeHost } from "~settings"
import { ThemeProvider } from "~theme"
import { useSettings } from "~useSettings"

export default function CodeFinderPage() {
  const { settings, settingsLoading, settingsError, reloadSettings } =
    useSettings()
  const [aliases, setAliases] = useState<MailcowAlias[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const [attempt, setAttempt] = useState(0)
  const host = normalizeHost(settings.host)
  const params = new URLSearchParams(location.search)
  const tab = params.get("tab")
  const frame = params.get("frame")
  const token = params.get("token")
  const target: InsertionTarget | undefined =
    tab && /^\d+$/.test(tab) && frame && /^\d+$/.test(frame) && token
      ? { tabId: Number(tab), frameId: Number(frame), token }
      : undefined

  useEffect(() => {
    if (!host || settingsLoading || settingsError) return
    let active = true
    setLoading(true)
    setError(undefined)
    void fetchAliases(host)
      .then(
        (value) => {
          if (active) setAliases(value)
        },
        (error: unknown) => {
          if (active)
            setError(
              error instanceof Error
                ? error
                : new Error("Could not load aliases.")
            )
        }
      )
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [host, settingsLoading, settingsError, attempt])

  return (
    <ThemeProvider>
      {settingsError ? (
        <Alert title="Unable to load settings">
          {settingsError.message}
          <Button onClick={reloadSettings}>Retry loading settings</Button>
        </Alert>
      ) : settingsLoading ? (
        <Text p="sm">Loading settings…</Text>
      ) : !host ? (
        <Alert>
          Configure your Mailcow host in{" "}
          <a href="/options.html" target="_blank">
            options
          </a>
          .
        </Alert>
      ) : loading ? (
        <Text p="sm">Loading aliases…</Text>
      ) : (
        <>
          {error && (
            <Alert color="yellow">
              {error.message}{" "}
              {error instanceof MailcowSessionError && (
                <a href={host} target="_blank" rel="noreferrer">
                  Sign in to Mailcow
                </a>
              )}
              <Button onClick={() => setAttempt(attempt + 1)}>
                Retry loading aliases
              </Button>
            </Alert>
          )}
          {!target && (
            <Text p="sm" size="sm">
              Copy a code below, then paste it into the login field.
            </Text>
          )}
          <CodeFinder
            key={`${host}:${attempt}`}
            host={host}
            aliases={aliases}
            hostname={params.get("site") ?? undefined}
            target={target}
          />
        </>
      )}
    </ThemeProvider>
  )
}
