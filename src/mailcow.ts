export class MailcowSessionError extends Error {
  constructor(message = "Your Mailcow session has expired. Sign in again.") {
    super(message)
    this.name = "MailcowSessionError"
  }
}

// Use the browser's existing Mailcow login for user-scoped API endpoints.
export async function mailcowFetch<T>(
  host: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), 10000)

  try {
    const headers = new Headers(init.headers)
    if (init.body && !headers.has("Content-Type"))
      headers.set("Content-Type", "application/json")

    const response = await fetch(`${host.replace(/\/$/, "")}${path}`, {
      ...init,
      credentials: "include",
      headers,
      signal: controller.signal
    })

    if (
      response.status === 401 ||
      response.status === 403 ||
      response.redirected
    )
      throw new MailcowSessionError()

    if (!response.ok)
      throw new Error(`Mailcow returned HTTP ${response.status}`)

    const contentType = response.headers.get("content-type") ?? ""
    if (!contentType.includes("application/json"))
      throw new MailcowSessionError()

    return await response.json()
  } finally {
    clearTimeout(timeoutId)
  }
}

export interface MailcowAlias {
  address: string
  goto: string
  description: string
  // Expiration as a Unix timestamp in seconds.
  validity: number | string
  permanent: number | string
  created: Date
}

interface MailcowAliasResponse extends Omit<MailcowAlias, "created"> {
  created: string
}

export interface CreateAliasOptions {
  domain: string
  description: string
  // Lifetime in hours; Mailcow defaults to one year when omitted.
  validity?: number
  permanent?: boolean
}

export async function fetchAliases(host: string): Promise<MailcowAlias[]> {
  const data = await mailcowFetch<
    MailcowAliasResponse[] | Record<string, never>
  >(host, "/api/v1/get/time_limited_aliases")

  // Mailcow serializes an empty result as an object, not an array.
  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Object.keys(data).length === 0
  )
    return []

  if (
    !Array.isArray(data) ||
    data.some(
      (alias) =>
        !alias ||
        typeof alias.address !== "string" ||
        typeof alias.created !== "string"
    )
  )
    throw new Error("Mailcow did not return aliases")

  return data.map((alias) => {
    const created = new Date(alias.created)
    if (Number.isNaN(created.getTime()))
      throw new Error("Mailcow returned an invalid alias creation date")

    return { ...alias, created }
  })
}

export async function generateAlias(
  host: string,
  { domain, description, validity, permanent }: CreateAliasOptions
): Promise<MailcowAlias> {
  const previousAddresses = new Set(
    (await fetchAliases(host)).map((alias) => alias.address)
  )

  const data = await mailcowFetch<{ type: string }[]>(
    host,
    "/api/v1/add/time_limited_alias",
    {
      method: "POST",
      body: JSON.stringify({ domain, description, validity, permanent })
    }
  )

  if (!Array.isArray(data) || data[0]?.type !== "success")
    throw new Error("Failed to generate alias")

  // Creation returns a status without the server-generated address.
  const matches = (await fetchAliases(host)).filter(
    (alias) =>
      !previousAddresses.has(alias.address) &&
      alias.description === description &&
      alias.address.endsWith(`@${domain}`)
  )
  if (matches.length !== 1)
    throw new Error("Alias was created but could not be uniquely identified")

  return matches[0]
}

export async function deleteAlias(
  host: string,
  address: string
): Promise<boolean> {
  const data = await mailcowFetch<{ type: string }[]>(
    host,
    "/api/v1/delete/time_limited_alias",
    { method: "POST", body: JSON.stringify([address]) }
  )

  return Array.isArray(data) && data[0]?.type === "success"
}
