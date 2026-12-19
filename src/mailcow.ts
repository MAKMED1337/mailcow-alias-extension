import * as v from "valibot"

export class MailcowSessionError extends Error {
  constructor(message = "Your Mailcow session has expired. Sign in again.") {
    super(message)
    this.name = "MailcowSessionError"
  }
}

// Use the browser's existing Mailcow login for user-scoped requests.
async function mailcowRequest<T>(
  host: string,
  path: string,
  readResponse: (response: Response) => Promise<T>,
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

    return await readResponse(response)
  } finally {
    clearTimeout(timeoutId)
  }
}

export function mailcowJson(
  host: string,
  path: string,
  init: RequestInit = {}
): Promise<unknown> {
  return mailcowRequest<unknown>(
    host,
    path,
    async (response) => {
      const contentType = response.headers.get("content-type") ?? ""
      if (!contentType.includes("application/json"))
        throw new MailcowSessionError()

      return response.json()
    },
    init
  )
}

export interface MailcowAccount {
  username: string
  primaryDomain: string
}

export async function detectMailcowAccount(
  host: string
): Promise<MailcowAccount> {
  const html = await mailcowRequest(host, "/user", (response) =>
    response.text()
  )
  const document = new DOMParser().parseFromString(html, "text/html")
  // The first text node excludes the administrator's name during delegated login.
  const username = document
    .querySelector("b.username-lia")
    ?.firstChild?.textContent?.trim()
  const separator = username?.lastIndexOf("@") ?? -1
  if (!username || separator < 1 || separator === username.length - 1)
    throw new MailcowSessionError()

  return {
    username,
    primaryDomain: username.slice(separator + 1).toLowerCase()
  }
}

const aliasError = "Mailcow did not return aliases"
const expirationError = "Mailcow returned an invalid alias expiration"
const addressSchema = v.pipe(
  v.string(aliasError),
  v.check((value) => value.trim().length > 0, aliasError)
)
const aliasSchema = v.object(
  {
    address: addressSchema,
    goto: addressSchema,
    description: v.string(aliasError),
    created: v.pipe(
      v.string(aliasError),
      v.transform((value) => new Date(value)),
      v.check(
        (date) => !Number.isNaN(date.getTime()),
        "Mailcow returned an invalid alias creation date"
      )
    ),
    permanent: v.pipe(
      v.union(
        [v.boolean(), v.picklist([0, 1, "0", "1"])],
        "Mailcow returned invalid alias permanence"
      ),
      v.transform((value) => value === true || value === 1 || value === "1")
    ),
    // Expiration as a Unix timestamp in seconds.
    validity: v.pipe(
      v.union(
        [
          v.number(),
          v.pipe(
            v.string(),
            v.regex(/^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?$/, expirationError)
          )
        ],
        expirationError
      ),
      v.transform(Number),
      v.finite(expirationError),
      v.minValue(0, expirationError)
    )
  },
  aliasError
)

export type MailcowAlias = v.InferOutput<typeof aliasSchema>

export interface CreateAliasOptions {
  domain: string
  description: string
  // Lifetime in hours; omitted for permanent aliases.
  validityHours?: number
}

export async function fetchAliases(host: string): Promise<MailcowAlias[]> {
  const data = await mailcowJson(host, "/api/v1/get/time_limited_aliases")

  // Mailcow serializes an empty result as an object, not an array.
  if (
    data &&
    typeof data === "object" &&
    !Array.isArray(data) &&
    Object.keys(data).length === 0
  )
    return []

  return v.parse(v.array(aliasSchema, aliasError), data)
}

const mutationResponseSchema = v.pipe(
  v.array(v.object({ type: v.literal("success") })),
  v.minLength(1)
)

function requireMutationSuccess(data: unknown, message: string): void {
  if (!v.safeParse(mutationResponseSchema, data).success)
    throw new Error(message)
}

export async function generateAlias(
  host: string,
  options: CreateAliasOptions
): Promise<MailcowAlias> {
  const { domain, description } = options
  const validityHours = v.parse(
    v.optional(v.pipe(v.number(), v.finite(), v.gtValue(0))),
    options.validityHours,
    { message: "Alias lifetime must be a positive, finite number of hours" }
  )
  const request = {
    domain,
    description,
    ...(validityHours === undefined
      ? { permanent: true }
      : { permanent: false, validity: validityHours })
  }
  const previousAddresses = new Set(
    (await fetchAliases(host)).map((alias) => alias.address)
  )

  const data = await mailcowJson(host, "/api/v1/add/time_limited_alias", {
    method: "POST",
    body: JSON.stringify(request)
  })

  requireMutationSuccess(data, "Failed to generate alias")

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
): Promise<void> {
  const data = await mailcowJson(host, "/api/v1/delete/time_limited_alias", {
    method: "POST",
    body: JSON.stringify([address])
  })

  requireMutationSuccess(data, "Failed to delete alias")
}

export async function fetchMailboxNames(host: string, username: string) {
  const data = await mailcowJson(
    host,
    "/api/v1/get/mailbox/" + encodeURIComponent(username)
  )
  const account = v.safeParse(
    v.object({ username: v.string(), name: v.string() }),
    data
  )
  if (
    !account.success ||
    account.output.username.toLowerCase() !== username.toLowerCase()
  )
    return
  const display = account.output.name.trim()
  if (!display || display.includes("@")) return
  const parts = display.split(/\s*,\s*/)
  if (parts.length === 2 && parts.every(Boolean))
    return { first: parts[1], last: parts[0] }
  if (parts.length !== 1) return
  const [first, ...rest] = display.split(/\s+/)
  if (rest.length) return { first, last: rest.join(" ") }
}
