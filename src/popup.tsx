import { Alert, Skeleton } from "@mantine/core"
import { useEffect, useState } from "react"
import { AlertCircle } from "tabler-icons-react"
import { useStorage } from "@plasmohq/storage/hook"
import { AliasTable } from "~Components/AliasTable"
import { type MailcowAlias, MailcowSessionError, fetchAliases } from "~mailcow"
import { ThemeProvider } from "~theme"
import type { Settings } from "~settings"
import { extensionStorage } from "~storage"

export default function IndexPopup() {
  const [aliases, setAliases] = useState<MailcowAlias[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()

  // initialize as loading and then set to the actual value
  const [settings] = useStorage<Settings | "loading">(
    { key: "settings", instance: extensionStorage },
    "loading"
  )

  const host = settings !== "loading" ? settings?.host : undefined

  useEffect(() => {
    setAliases([])
    setError(undefined)
    if (!host) {
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    fetchAliases(host)
      .then((aliases) => {
        if (!cancelled) setAliases(aliases)
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setError(
            error instanceof Error ? error : new Error("Failed to load aliases")
          )
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [host])

  return (
    <ThemeProvider>
      <Skeleton
        visible={settings === "loading" || loading}
        sx={{ minWidth: "600px", minHeight: "300px" }}>
        {error ? (
          <Alert
            icon={<AlertCircle size={16} />}
            title="Unable to load aliases"
            color="red">
            {error.message}{" "}
            {error instanceof MailcowSessionError && (
              <a href={host} target="_blank" rel="noreferrer">
                Sign in to Mailcow
              </a>
            )}
          </Alert>
        ) : host ? (
          <AliasTable host={host} aliases={aliases} setAliases={setAliases} />
        ) : (
          <Alert
            icon={<AlertCircle size={16} />}
            title="Warning"
            color="yellow">
            Initial setup is missing to begin using this extension. Please visit
            the{" "}
            <a href="/options.html" target="_blank">
              options
            </a>{" "}
            page and configure your Mailcow instance.
          </Alert>
        )}
      </Skeleton>
    </ThemeProvider>
  )
}
