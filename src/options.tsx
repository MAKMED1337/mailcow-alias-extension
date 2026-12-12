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

import {
  type MailcowAccount,
  MailcowSessionError,
  detectMailcowAccount,
  fetchAliases
} from "~mailcow"
import { normalizeHost, requireSettings, validateSettings } from "~settings"
import { extensionStorage } from "~storage"
import { ThemeProvider } from "~theme"
import { useSettings } from "~useSettings"

const DURATION_OPTIONS = [
  { value: "permanent", label: "Permanent" },
  { value: "1", label: "1 hour" },
  { value: "24", label: "1 day" },
  { value: "168", label: "1 week" },
  { value: "744", label: "31 days" },
  { value: "8760", label: "1 year" },
  { value: "87600", label: "10 years" }
]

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
  const {
    settings,
    settingsLoading,
    settingsError,
    reloadSettings,
    updateSettings
  } = useSettings()
  const [initialSetup, setInitialSetup] = useStorage<boolean>(
    { key: "initialSetup", instance: extensionStorage },
    false
  )
  const [loading, setLoading] = useState(false)
  const [account, setAccount] = useState<MailcowAccount>()
  const [draft, setDraft] = useState(settings)
  const { host, aliasDomain, aliasValidityHours } = draft
  useEffect(() => setDraft(settings), [settings])

  const validation = validateSettings(draft, true)
  const normalizedHost = normalizeHost(host)
  const normalizedAliasDomain = validation.settings.aliasDomain
  const formValid = validation.valid
  const changesSaved =
    !settingsLoading &&
    settings.host === normalizedHost &&
    settings.aliasDomain === normalizedAliasDomain &&
    settings.aliasValidityHours === aliasValidityHours

  useEffect(() => setAccount(undefined), [normalizedHost])

  async function saveSettings() {
    if (
      !normalizedHost ||
      !formValid ||
      loading ||
      settingsLoading ||
      settingsError
    )
      return
    setLoading(true)
    setAccount(undefined)
    try {
      const account = await detectMailcowAccount(normalizedHost)
      const domain = normalizedAliasDomain || account.primaryDomain
      const updatedSettings = requireSettings({
        ...draft,
        host: normalizedHost,
        aliasDomain: domain
      })
      await fetchAliases(normalizedHost)
      await updateSettings(updatedSettings)
      setDraft(updatedSettings)
      setAccount(account)
      notifications.show({
        title: "Connected",
        message: `Signed in as ${account.username}`,
        color: "green"
      })
    } catch (error) {
      if (error instanceof MailcowSessionError)
        chrome.tabs.create({ url: normalizedHost })
      notifications.show({
        title: "Could not save Mailcow settings",
        message:
          error instanceof Error ? error.message : "Mailcow request failed",
        color: "red"
      })
    } finally {
      setLoading(false)
    }
  }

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
              onChange={(event) =>
                setDraft({ ...draft, host: event.currentTarget.value })
              }
              error={host === "" ? null : validation.errors.host}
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
              onChange={(event) =>
                setDraft({ ...draft, aliasDomain: event.currentTarget.value })
              }
              error={validation.errors.aliasDomain}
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
              data={
                aliasValidityHours !== undefined &&
                !DURATION_OPTIONS.some(
                  (option) => option.value === String(aliasValidityHours)
                )
                  ? [
                      ...DURATION_OPTIONS,
                      {
                        value: String(aliasValidityHours),
                        label: `${aliasValidityHours} hours`
                      }
                    ]
                  : DURATION_OPTIONS
              }
              error={validation.errors.aliasValidityHours}
              value={aliasValidityHours?.toString() ?? "permanent"}
              onChange={(event) => {
                const value = event.currentTarget.value
                setDraft({
                  ...draft,
                  aliasValidityHours:
                    value === "permanent" ? undefined : Number(value)
                })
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
              disabled={
                loading || settingsLoading || !!settingsError || !formValid
              }
              onClick={saveSettings}>
              Save & Test Mailcow Session
            </Button>
          </Group>
        </Skeleton>
      </Card>
    </ThemeProvider>
  )
}
