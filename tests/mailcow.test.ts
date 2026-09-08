import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"

import { MailcowSessionError, mailcowFetch } from "~mailcow"

const host = "https://mail.example.com"
const path = "/api/v1/get/time_limited_aliases"
const originalFetch = global.fetch

function jsonResponse(overrides: Partial<Response> = {}): Response {
  return {
    ok: true,
    redirected: false,
    status: 200,
    headers: new Headers({ "Content-Type": "application/json" }),
    json: async () => [],
    ...overrides
  } as Response
}

describe("Mailcow session requests", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    global.fetch = jest.fn<typeof fetch>()
  })

  afterEach(() => {
    expect(jest.getTimerCount()).toBe(0)
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  it("uses session cookies without an API key and accepts a trailing slash", async () => {
    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse())

    await expect(mailcowFetch(`${host}/`, path)).resolves.toEqual([])
    expect(fetch).toHaveBeenCalledWith(
      `${host}${path}`,
      expect.objectContaining({ credentials: "include" })
    )
    const headers = new Headers(jest.mocked(fetch).mock.calls[0][1]?.headers)
    expect(headers.has("X-API-Key")).toBe(false)
  })

  it("sends JSON and preserves caller headers", async () => {
    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse())
    const body = JSON.stringify({ domain: "example.com" })

    await mailcowFetch(host, "/api/v1/add/time_limited_alias", {
      method: "POST",
      body,
      headers: new Headers({ Accept: "application/json" })
    })

    const init = jest.mocked(fetch).mock.calls[0][1]!
    expect(init).toMatchObject({ method: "POST", body, credentials: "include" })
    const headers = new Headers(init.headers)
    expect(headers.get("Content-Type")).toBe("application/json")
    expect(headers.get("Accept")).toBe("application/json")
  })

  it.each([
    { ok: false, status: 401 },
    { ok: false, status: 403 },
    { redirected: true },
    { headers: new Headers({ "Content-Type": "text/html" }) }
  ])("reports an expired session for %p", async (response) => {
    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse(response))

    await expect(mailcowFetch(host, path)).rejects.toBeInstanceOf(
      MailcowSessionError
    )
  })

  it("reports other HTTP failures", async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ ok: false, status: 500 }))

    await expect(mailcowFetch(host, path)).rejects.toThrow(
      "Mailcow returned HTTP 500"
    )
  })

  it("propagates network errors", async () => {
    const error = new TypeError("Failed to fetch")
    jest.mocked(fetch).mockRejectedValueOnce(error)

    await expect(mailcowFetch(host, path)).rejects.toBe(error)
  })

  it("aborts a stalled response body after ten seconds", async () => {
    const error = new DOMException("The operation was aborted", "AbortError")
    jest.mocked(fetch).mockImplementationOnce(async (_url, init) =>
      jsonResponse({
        json: () =>
          new Promise((_resolve, reject) => {
            init!.signal!.addEventListener("abort", () => reject(error))
          })
      })
    )

    const result = expect(mailcowFetch(host, path)).rejects.toBe(error)
    await jest.advanceTimersByTimeAsync(10000)
    await result
    expect(jest.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true)
  })
})
