import { Alert, Button, Select, Stack, Text, TextInput } from "@mantine/core"
import { useState } from "react"

import { CodeResults } from "~Components/CodeResults"
import {
  type InsertionTarget,
  type LoginCode,
  aliasesForWebsite
} from "~loginCodes"
import {
  type MailcowAlias,
  MailcowSessionError,
  detectMailcowAccount
} from "~mailcow"
import { findSogoCodes } from "~sogo"
import { SogoSessionError } from "~sogoClient"

export function CodeFinder({
  host,
  aliases,
  hostname,
  target
}: {
  host: string
  aliases: MailcowAlias[]
  hostname?: string
  target?: InsertionTarget
}) {
  const matches = aliasesForWebsite(aliases, hostname)
  const [recipient, setRecipient] = useState(
    matches.length === 1 ? matches[0].address : ""
  )
  const [codes, setCodes] = useState<LoginCode[]>([])
  const [busy, setBusy] = useState(false)
  const [searched, setSearched] = useState(false)
  const [error, setError] = useState<Error>()
  const sorted = [
    ...matches,
    ...aliases.filter((alias) => !matches.includes(alias))
  ]

  function changeRecipient(value: string) {
    setRecipient(value)
    setCodes([])
    setSearched(false)
    setError(undefined)
  }

  async function search() {
    setBusy(true)
    setCodes([])
    setError(undefined)

    setSearched(false)
    try {
      const account = await detectMailcowAccount(host)
      setCodes(await findSogoCodes(host, account.username, recipient))
      setSearched(true)
    } catch (error) {
      setError(
        error instanceof Error ? error : new Error("Could not search SOGo.")
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Stack p="sm" spacing="sm">
      <Text weight={600}>Find login code</Text>
      {hostname && (
        <Text size="sm" color="dimmed">
          {hostname}
        </Text>
      )}
      <Select
        label="Choose an alias"
        placeholder="Select an alias or enter an address below"
        searchable
        clearable
        disabled={busy}
        value={
          aliases.some((alias) => alias.address === recipient)
            ? recipient
            : null
        }
        data={sorted.map((alias) => ({
          value: alias.address,
          label: `${alias.address} — ${alias.description || "No description"}`
        }))}
        onChange={(value) => changeRecipient(value ?? "")}
      />
      <TextInput
        label="Recipient email address"
        value={recipient}
        disabled={busy}
        onChange={(event) => changeRecipient(event.currentTarget.value)}
      />
      <Text size="xs" color="dimmed">
        Searches up to 20 inbox messages dated today or yesterday. Fetching
        messages may mark them as read in SOGo.
      </Text>
      <Button
        onClick={search}
        loading={busy}
        disabled={!recipient.trim() || busy}>
        Search SOGo
      </Button>
      {error && (
        <Alert color="red" title="Code lookup">
          {error.message}{" "}
          {error instanceof SogoSessionError && (
            <a href={`${host}/SOGo/`} target="_blank" rel="noreferrer">
              Sign in to SOGo
            </a>
          )}
          {error instanceof MailcowSessionError && (
            <a href={host} target="_blank" rel="noreferrer">
              Sign in to Mailcow
            </a>
          )}
        </Alert>
      )}
      {searched && codes.length === 0 && (
        <Text role="status" size="sm">
          No matching codes found. Check the recipient, wait for delivery and
          search again, or open SOGo to check other folders.
        </Text>
      )}
      {codes.length > 0 && <CodeResults codes={codes} target={target} />}
      <a href={`${host}/SOGo/`} target="_blank" rel="noreferrer">
        Open SOGo webmail
      </a>
    </Stack>
  )
}
