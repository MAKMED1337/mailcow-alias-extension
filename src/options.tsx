import {
  Alert,
  Button,
  Card,
  Group,
  Modal,
  NativeSelect,
  Skeleton,
  Text,
  TextInput,
  createStyles
} from "@mantine/core"
import { notifications } from "@mantine/notifications"
import { useEffect, useState } from "react"

import { useStorage } from "@plasmohq/storage/hook"
import { type MailcowAccount, detectMailcowAccount, fetchAliases } from "~mailcow"
import type { Settings } from "~settings"
import { extensionStorage } from "~storage"
import { ThemeProvider } from "~theme"
import { useSettings } from "~useSettings"

const DOMAIN_REGEX =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/

const DURATION_OPTIONS = [
  { value: "permanent", label: "Permanent" },
  { value: "1", label: "1 hour" },
  { value: "24", label: "1 day" },
  { value: "168", label: "1 week" },
  { value: "744", label: "31 days" },
  { value: "8760", label: "1 year" },
  { value: "87600", label: "10 years" }
]

function normalizeHost(value: string): string | null {
  try {
    const url = new URL(value.trim())
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.origin
      : null
  } catch {
    return null
  }
}

const useStyles = createStyles((theme) => ({
  item: {
    "& + &": {
      paddingTop: theme.spacing.sm,
      marginTop: theme.spacing.sm,
      borderTop: `1px solid ${theme.colors.dark[4]}`
    }
  }
}))

export default function IndexOptions() {
  const { classes } = useStyles()
  const { settings, settingsLoading, settingsError, reloadSettings, updateSettings } = useSettings()
  const [initialSetup, setInitialSetup] = useStorage<boolean>(
    { key: "initialSetup", instance: extensionStorage },
    false
  )
  const [loading, setLoading] = useState(false)
  const [account, setAccount] = useState<MailcowAccount>()
  const [host, setHost] = useState("")
  const [aliasDomain, setAliasDomain] = useState("")
  const [aliasValidityHours, setAliasValidityHours] = useState<number>()

  useEffect(() => {
    setHost(settings.host)
    setAliasDomain(settings.aliasDomain)
    setAliasValidityHours(settings.aliasValidityHours)
  }, [settings])

  const normalizedHost = normalizeHost(host)
  const normalizedAliasDomain = aliasDomain.trim().toLowerCase()
  const formValid =
    normalizedHost !== null &&
    (normalizedAliasDomain === "" || DOMAIN_REGEX.test(normalizedAliasDomain))
  const changesSaved =
    !settingsLoading &&
    settings.host === normalizedHost &&
    settings.aliasDomain === normalizedAliasDomain &&
    settings.aliasValidityHours === aliasValidityHours

  useEffect(() => setAccount(undefined), [normalizedHost])

  return (
    <ThemeProvider>
      <Modal
        opened={initialSetup}
        centered
        withCloseButton={false}
        closeOnClickOutside={false}
        onClose={() => setInitialSetup(false)}
        title={<Text fw={700}>Thank you for installing!</Text>}>
        <Text c="dimmed">
          Please configure your Mailcow details to use the extension. You can
          change these settings later in the extension's settings.
          <br />
          To generate an alias, right click anywhere on a page and select the
          "Generate Alias" option. The alias will be automatically copied to
          your clipboard.
          <br />
          If you want to view all your aliases, click on the icon in the
          extension menu.
        </Text>
        <Button fullWidth mt={10} onClick={() => setInitialSetup(false)}>
          I Understand
        </Button>
      </Modal>

      <Card
        withBorder
        radius="md"
        p="xl"
        m="lg"
        sx={{ backgroundColor: "dark.7" }}>
        <Skeleton visible={settingsLoading}>
          {settingsError && (
            <Alert title="Unable to load settings" color="red">
              {settingsError.message}
              <Button onClick={reloadSettings}>Retry loading settings</Button>
            </Alert>
          )}
          <Group position="apart">
            <div>
              <Text size="lg" sx={{ lineHeight: 1 }} weight={700}>
                Extension Configuration
              </Text>
              <Text size="xs" color="dimmed" mt={3} mb="xl">
                Generate aliases for your signed-in Mailcow mailbox
              </Text>
            </div>
            <Text
              size="xs"
              color="dimmed"
              c={changesSaved ? "gray.4" : "red.8"}>
              {changesSaved ? "All changes saved" : "Unsaved changes"}
            </Text>
          </Group>

          <Group position="apart" noWrap spacing="xl" className={classes.item}>
            <div>
              <Text>Host</Text>
              <Text size="xs" color="dimmed">
                URL of your Mailcow instance
              </Text>
            </div>
            <TextInput
              aria-label="Host"
              value={host}
              onChange={(event) => setHost(event.currentTarget.value)}
              error={host === "" || normalizedHost ? null : "Invalid Host URL"}
              placeholder="https://mail.example.com"
              disabled={loading}
              size="md"
              sx={{ width: "30%" }}
            />
          </Group>

          <Group position="apart" noWrap spacing="xl" className={classes.item}>
            <div>
              <Text>Alias Domain</Text>
              <Text size="xs" color="dimmed">
                Optional; leave blank to use your mailbox's domain
              </Text>
            </div>
            <TextInput
              aria-label="Alias Domain"
              value={aliasDomain}
              onChange={(event) => setAliasDomain(event.currentTarget.value)}
              error={
                normalizedAliasDomain === "" ||
                DOMAIN_REGEX.test(normalizedAliasDomain)
                  ? null
                  : "Invalid domain"
              }
              placeholder="example.com"
              disabled={loading}
              size="md"
              sx={{ width: "30%" }}
            />
          </Group>

          <Group position="apart" noWrap spacing="xl" className={classes.item}>
            <div>
              <Text>Default Alias Duration</Text>
              <Text size="xs" color="dimmed">
                How long newly generated aliases remain active
              </Text>
            </div>
            <NativeSelect
              aria-label="Default Alias Duration"
              data={DURATION_OPTIONS}
              value={aliasValidityHours?.toString() ?? "permanent"}
              onChange={(event) => {
                const value = event.currentTarget.value
                setAliasValidityHours(
                  value === "permanent" ? undefined : Number(value)
                )
              }}
              disabled={loading}
              size="md"
              sx={{ width: "30%" }}
            />
          </Group>

          <Group position="apart" noWrap spacing="xl" className={classes.item}>
            <div>
              <Text>Mailcow Account</Text>
              <Text size="xs" color="dimmed">
                Detected when you save and test the session
              </Text>
            </div>
            <TextInput
              aria-label="Mailcow Account"
              value={account?.username ?? ""}
              placeholder="Not checked yet"
              readOnly
              size="md"
              sx={{ width: "30%" }}
            />
          </Group>

          <Group position="apart" noWrap spacing="xl" className={classes.item}>
            <div>
              <Text>Mailcow Login</Text>
              <Text size="xs" color="dimmed">
                Sign in to your mailbox in this browser. The mailbox must have
                spam-alias access enabled.
              </Text>
            </div>
            <Button
              variant="light"
              disabled={!normalizedHost}
              onClick={() => chrome.tabs.create({ url: normalizedHost! })}>
              Open Mailcow Login
            </Button>
          </Group>

          <Group position="center" mt="sm" pt="sm">
            <Button
              variant="light"
              size="xl"
              fullWidth
              loading={loading}
              disabled={loading || settingsLoading || !!settingsError || !formValid}
              onClick={async () => {
                if (!normalizedHost || !formValid || loading) return
                setLoading(true)
                setAccount(undefined)
                try {
                  const account = await detectMailcowAccount(normalizedHost)
                  const domain = normalizedAliasDomain || account.primaryDomain
                  if (!DOMAIN_REGEX.test(domain))
                    throw new Error("Mailcow returned an invalid mailbox domain")
                  await fetchAliases(normalizedHost)
                  const updatedSettings: Settings = {
                    host: normalizedHost,
                    aliasDomain: domain
                  }
                  if (aliasValidityHours !== undefined)
                    updatedSettings.aliasValidityHours = aliasValidityHours
                  await updateSettings(updatedSettings)
                  setAliasDomain(domain)
                  setAccount(account)
                  notifications.show({
                    title: "Connected",
                    message: `Signed in as ${account.username}`,
                    color: "green"
                  })
                } catch (error) {
                  notifications.show({
                    title: "Could not save Mailcow settings",
                    message:
                      error instanceof Error
                        ? error.message
                        : "Mailcow request failed",
                    color: "red"
                  })
                } finally {
                  setLoading(false)
                }
              }}>
              Save & Test Mailcow Session
            </Button>
          </Group>
        </Skeleton>
      </Card>
    </ThemeProvider>
  )
}
