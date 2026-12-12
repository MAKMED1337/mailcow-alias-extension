export class SogoSessionError extends Error {
  constructor() {
    super("Sign in to SOGo webmail with the same mailbox, then search again.")
    this.name = "SogoSessionError"
  }
}

export function xsrfToken(host: string): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    chrome.cookies.get(
      { url: `${host}/SOGo/`, name: "XSRF-TOKEN" },
      (cookie) => {
        if (chrome.runtime.lastError)
          reject(
            new Error(
              "Could not access the SOGo session. Check extension permissions."
            )
          )
        else resolve(cookie?.value)
      }
    )
  })
}

export async function sogoJson(
  url: string,
  token: string | undefined,
  body?: unknown
): Promise<unknown> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    const response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      credentials: "include",
      redirect: "manual",
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { "X-XSRF-TOKEN": token } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    })
    if (
      response.type === "opaqueredirect" ||
      [301, 302, 303, 307, 308, 401, 403].includes(response.status)
    )
      throw new SogoSessionError()
    if (!response.ok)
      throw new Error(
        `SOGo returned HTTP ${response.status}. Open webmail and check your inbox.`
      )
    // viewplain returns JSON with a text content type on some SOGo versions.
    const text = await response.text()
    if (text.trimStart().startsWith("<")) throw new SogoSessionError()
    try {
      return JSON.parse(text) as unknown
    } catch {
      throw new Error("SOGo returned an unsupported response.")
    }
  } finally {
    clearTimeout(timeout)
  }
}
