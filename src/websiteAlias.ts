import type { CreateAliasOptions } from "~mailcow"
import type { Settings } from "~settings"

export function getWebsiteHostname(
  url: string | undefined
): string | undefined {
  try {
    const site = new URL(url ?? "")
    return site.protocol === "http:" || site.protocol === "https:"
      ? site.hostname
      : undefined
  } catch {
    return undefined
  }
}

export function buildWebsiteAliasOptions(
  settings: Pick<Settings, "aliasDomain" | "aliasValidityHours">,
  hostname: string,
  note = ""
): CreateAliasOptions {
  const description = note.trim()
  return {
    domain: settings.aliasDomain,
    description: description ? `${hostname} - ${description}` : hostname,
    validityHours: settings.aliasValidityHours
  }
}
