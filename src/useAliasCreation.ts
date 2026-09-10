import { notifications } from "@mantine/notifications"
import { useLayoutEffect, useRef, useState } from "react"

import { type MailcowAlias, MailcowSessionError, generateAlias } from "~mailcow"
import type { Settings } from "~settings"
import { buildWebsiteAliasOptions } from "~websiteAlias"

async function copyCreatedAlias(
  address: string,
  isCurrentRequest: () => boolean
) {
  let copied = false
  try {
    await navigator.clipboard.writeText(address)
    copied = true
  } catch {
    // The alias is already in the list, even when copying fails.
  }
  if (!isCurrentRequest()) return
  notifications.show(
    copied
      ? { title: "Alias created and copied", message: address, color: "green" }
      : {
          title: "Alias created, but copying failed",
          message: "You can copy the address from the alias list.",
          color: "yellow"
        }
  )
}

function reportCreationError(error: unknown, host: string) {
  notifications.show({
    title: "Could not create alias",
    message: error instanceof Error ? error.message : "Mailcow request failed",
    color: "red"
  })
  if (error instanceof MailcowSessionError) chrome.tabs.create({ url: host })
}

export function useAliasCreation(
  settings: Settings,
  ready: boolean,
  loading: boolean,
  onCreated: (alias: MailcowAlias) => void
) {
  const [note, setNote] = useState("")
  const [generating, setGenerating] = useState(false)
  const pending = useRef(false)
  const generation = useRef(0)
  const canCreateAliases = ready && !!settings.aliasDomain

  useLayoutEffect(() => {
    pending.current = false
    setGenerating(false)
    // Invalidate on every view change: returning A → B → A is a new view.
    return () => {
      generation.current++
    }
  }, [settings.host, ready])

  async function createAlias(hostname: string | undefined) {
    if (!canCreateAliases || !hostname || loading || pending.current) return
    const requestGeneration = generation.current
    const isCurrentRequest = () => generation.current === requestGeneration
    pending.current = true
    setGenerating(true)
    try {
      const alias = await generateAlias(
        settings.host,
        buildWebsiteAliasOptions(settings, hostname, note)
      )
      if (!isCurrentRequest()) return
      onCreated(alias)
      setNote("")
      await copyCreatedAlias(alias.address, isCurrentRequest)
    } catch (error) {
      if (isCurrentRequest()) reportCreationError(error, settings.host)
    } finally {
      if (isCurrentRequest()) {
        pending.current = false
        setGenerating(false)
      }
    }
  }

  return { canCreateAliases, note, setNote, generating, createAlias }
}
