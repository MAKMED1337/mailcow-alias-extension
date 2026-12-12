import { Alert, Button, Group, Skeleton, Text, TextInput } from "@mantine/core"
import { useEffect, useState } from "react"
import { AlertCircle } from "tabler-icons-react"

import { AliasTable } from "~Components/AliasTable"
import { MailcowSessionError } from "~mailcow"
import { validateSettings } from "~settings"
import { ThemeProvider } from "~theme"
import { useAliases } from "~useAliases"
import { useSettings } from "~useSettings"
import { getWebsiteHostname } from "~websiteAlias"

export default function IndexPopup() {
  const [siteHostname, setSiteHostname] = useState<string>()

  const { settings, settingsLoading, settingsError, reloadSettings } =
    useSettings()
  const configuration = validateSettings(settings, true)
  const configurationError = Object.values(configuration.errors)
    .filter(Boolean)
    .join(" ")
  const { host } = configuration.settings

  const {
    aliases,
    deleting,
    removeAlias,
    loading,
    error,
    note,
    setNote,
    generating,
    createAlias,
    canCreateAliases
  } = useAliases(
    configuration.settings,
    !settingsLoading && !settingsError && configuration.valid
  )

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (chrome.runtime.lastError) return
      setSiteHostname(getWebsiteHostname(tabs[0]?.url))
    })
  }, [])

  return (
    <ThemeProvider>
      <Skeleton
        visible={settingsLoading || loading}
        sx={{ minWidth: "600px", minHeight: "300px" }}>
        {settingsError ? (
          <Alert title="Unable to load settings" color="red">
            {settingsError.message}
            <Button onClick={reloadSettings}>Retry loading settings</Button>
          </Alert>
        ) : !configuration.valid && settings.host ? (
          <Alert title="Check Mailcow configuration" color="yellow">
            {configurationError}{" "}
            <a href="/options.html" target="_blank">
              Open options
            </a>
          </Alert>
        ) : error ? (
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
                  generating || loading || !siteHostname || !canCreateAliases
                }
                loading={generating}
                onClick={() => createAlias(siteHostname)}>
                Generate Alias
              </Button>
            </Group>
            <AliasTable
              aliases={aliases}
              deleting={deleting}
              onDelete={removeAlias}
            />
            <Group p="sm">
              <Button
                variant="light"
                onClick={() => {
                  const params = new URLSearchParams(
                    siteHostname ? { site: siteHostname } : {}
                  )
                  chrome.tabs.create({
                    url: `${chrome.runtime.getURL(
                      "tabs/code-finder.html"
                    )}?${params}`
                  })
                }}>
                Find login code
              </Button>
            </Group>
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
