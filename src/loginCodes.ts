import type { MailcowAlias } from "~mailcow"

export function aliasesForWebsite(aliases: MailcowAlias[], hostname?: string) {
  if (!hostname) return []
  return aliases.filter((alias) => {
    const site = alias.description.split(" - ")[0].trim().toLowerCase()
    return (
      site === hostname.toLowerCase() ||
      site === `https://${hostname.toLowerCase()}`
    )
  })
}

// Require code-related language nearby instead of treating every number as a code.
export function extractLoginCodes(text: string): string[] {
  const codes = new Set<string>()
  const keyword =
    /\b(?:code|otp|passcode|verification|verify|authentication|security|one[ -]time|login|sign[ -]?in)\b/i
  for (const match of text.matchAll(/\b(?:\d{4,8}|[A-Z0-9]{6,10})\b/g)) {
    const value = match[0]
    if (!/\d/.test(value)) continue
    if (/^\d+$/.test(value) && value.length > 8) continue
    const index = match.index ?? 0
    const context = text.slice(
      Math.max(0, index - 80),
      index + value.length + 40
    )
    if (keyword.test(context)) codes.add(value)
  }
  return [...codes]
}

export interface LoginCode {
  code: string
  subject: string
  sender: string
  date: string
  uid: string
}
