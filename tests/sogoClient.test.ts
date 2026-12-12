import { afterEach, beforeEach, expect, it, jest } from "@jest/globals"

import { SogoSessionError, sogoJson } from "~sogoClient"

const originalFetch = global.fetch
const request = () => sogoJson("https://mail.example.com/SOGo/", "csrf-value")
beforeEach(() => {
  global.fetch = jest.fn<typeof fetch>()
})
afterEach(() => {
  global.fetch = originalFetch
})
function response(data: unknown, overrides: Partial<Response> = {}): Response {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(data),
    ...overrides
  } as Response
}

it.each([401, 403, 302])(
  "recognizes session failure HTTP %s",
  async (status) => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(response({}, { ok: false, status }))
    await expect(request()).rejects.toBeInstanceOf(SogoSessionError)
  }
)
it.each([
  { type: "opaqueredirect" as ResponseType },
  { text: async () => "<html>Sign in</html>" }
])(
  "recognizes login responses without following redirects: %p",
  async (overrides) => {
    jest.mocked(fetch).mockResolvedValueOnce(response({}, overrides))
    await expect(request()).rejects.toBeInstanceOf(SogoSessionError)
  }
)
it("aborts a stalled response body and clears the timer", async () => {
  jest.useFakeTimers()
  try {
    jest.mocked(fetch).mockImplementationOnce(async (_url, init) =>
      response(
        {},
        {
          text: () =>
            new Promise((_resolve, reject) =>
              init!.signal!.addEventListener("abort", () =>
                reject(new Error("Aborted"))
              )
            )
        }
      )
    )
    const pending = expect(request()).rejects.toThrow("Aborted")
    await jest.advanceTimersByTimeAsync(10000)
    await pending
    expect(jest.getTimerCount()).toBe(0)
  } finally {
    jest.useRealTimers()
  }
})
