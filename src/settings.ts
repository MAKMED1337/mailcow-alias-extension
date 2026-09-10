export interface Settings {
  host: string
  aliasDomain: string
  // Lifetime in hours; omitted for permanent aliases.
  aliasValidityHours?: number
}

export const DEFAULT_SETTINGS: Settings = {
  host: "",
  aliasDomain: ""
}

const DOMAIN_REGEX =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/

export function normalizeHost(value: unknown): string | null {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value.trim())
    return url.protocol === "https:" && !url.username && !url.password
      ? url.origin
      : null
  } catch {
    return null
  }
}

export function validateSettings(value: unknown, allowEmptyDomain = false) {
  const input = (
    value && typeof value === "object" ? value : {}
  ) as Partial<Settings>
  const host = normalizeHost(input.host)
  const aliasDomain =
    typeof input.aliasDomain === "string"
      ? input.aliasDomain.trim().toLowerCase()
      : ""
  const hours = input.aliasValidityHours
  const errors = {
    host: host ? undefined : "Enter an HTTPS Mailcow URL without credentials.",
    aliasDomain:
      (allowEmptyDomain &&
        typeof input.aliasDomain === "string" &&
        aliasDomain === "") ||
      (aliasDomain.length <= 253 && DOMAIN_REGEX.test(aliasDomain))
        ? undefined
        : "Enter a valid alias domain in options.",
    aliasValidityHours:
      hours === undefined ||
      (typeof hours === "number" && Number.isFinite(hours) && hours > 0)
        ? undefined
        : "Choose a positive, finite alias duration in options."
  }
  const settings: Settings = { host: host ?? "", aliasDomain }
  if (hours !== undefined) settings.aliasValidityHours = hours
  return { settings, errors, valid: !Object.values(errors).some(Boolean) }
}

export function requireSettings(value: unknown): Settings {
  const result = validateSettings(value)
  if (!result.valid)
    throw new Error(Object.values(result.errors).filter(Boolean).join(" "))
  return result.settings
}
