import {
  Alert,
  Button,
  Group,
  Skeleton,
  Text,
  TextInput
} from "@mantine/core"
import { notifications } from "@mantine/notifications"
import { useEffect, useRef, useState } from "react"
import { AlertCircle } from "tabler-icons-react"
import { useStorage } from "@plasmohq/storage/hook"
import { AliasTable } from "~Components/AliasTable"
import {
  type MailcowAlias,
  MailcowSessionError,
  fetchAliases,
  generateAlias,
  getAliasDurationOptions
} from "~mailcow"
import { ThemeProvider } from "~theme"
import { DEFAULT_SETTINGS, type Settings } from "~settings"
import { extensionStorage } from "~storage"

export default function IndexPopup() {
  const [aliases, setAliases] = useState<MailcowAlias[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<Error>()
  const [siteHostname, setSiteHostname] = useState<string>()
  const [note, setNote] = useState("")
  const [generating, setGenerating] = useState(false)
  const currentHost = useRef<string>()

  // initialize as loading and then set to the actual value
  const [storedSettings] = useStorage<Settings | "loading">(
    { key: "settings", instance: extensionStorage },
    "loading"
  )

  const settingsLoading = storedSettings === "loading"
  const { host, aliasDomain, aliasValidityHours } = settingsLoading
    ? DEFAULT_SETTINGS
    : storedSettings ?? DEFAULT_SETTINGS

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) return
      try {
        const site = new URL(tabs[0]?.url ?? "")
        if (site.protocol === "https:" || site.protocol === "http:")
          setSiteHostname(site.hostname)
      } catch {
        setSiteHostname(undefined)
      }
    })
  }, [])

  useEffect(() => {
    currentHost.current = host
    setGenerating(false)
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
      currentHost.current = undefined
    }
  }, [host])

  async function createAlias() {
    if (!host || !aliasDomain || !siteHostname || generating) return
    setGenerating(true)
    const trimmedNote = note.trim()
    try {
      const alias = await generateAlias(host, {
        domain: aliasDomain,
        description: trimmedNote
          ? `${siteHostname} - ${trimmedNote}`
          : siteHostname,
        ...getAliasDurationOptions(aliasValidityHours)
      })
      if (currentHost.current !== host) return
      setAliases((aliases) => [alias, ...aliases])
      setNote("")

      try {
        await navigator.clipboard.writeText(alias.address)
        notifications.show({
          title: "Alias created and copied",
          message: alias.address,
          color: "green"
        })
      } catch {
        notifications.show({
          title: "Alias created, but copying failed",
          message: "You can copy the address from the alias list.",
          color: "yellow"
        })
      }
    } catch (error) {
      if (currentHost.current !== host) return
      notifications.show({
        title: "Could not create alias",
        message:
          error instanceof Error ? error.message : "Mailcow request failed",
        color: "red"
      })
      if (error instanceof MailcowSessionError)
        chrome.tabs.create({ url: host })
    } finally {
      if (currentHost.current === host) setGenerating(false)
    }
  }

  return (
    <ThemeProvider>
      <Skeleton
        visible={settingsLoading || loading}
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
          <>
            <Group position="apart" align="end" p="sm">
              <Text size="sm" color="dimmed">
                {siteHostname ?? "Website unavailable"}
              </Text>
              <TextInput
                label="Optional description"
                value={note}
                onChange={(event) => setNote(event.currentTarget.value)}
                disabled={generating}
              />
              <Button
                disabled={
                  generating || loading || !siteHostname || !aliasDomain
                }
                loading={generating}
                onClick={createAlias}>
                Generate Alias
              </Button>
            </Group>
            <AliasTable host={host} aliases={aliases} setAliases={setAliases} />
          </>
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
