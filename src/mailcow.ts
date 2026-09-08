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
