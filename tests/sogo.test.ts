import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"

import { searchInbox } from "~sogo"

const host = "https://mail.example.com"
const originalFetch = global.fetch
function response(data: unknown, overrides: Partial<Response> = {}): Response {
  return {
    ok: true,
    status: 200,
    text: async () => JSON.stringify(data),
    ...overrides
  } as Response
}

beforeEach(() => {
  global.fetch = jest.fn<typeof fetch>()
  Object.assign(chrome, {
    cookies: {
      get: jest.fn(
        (_details: unknown, callback: (cookie: { value: string }) => void) =>
          callback({ value: "csrf-value" })
      )
    }
  })
})
afterEach(() => {
  global.fetch = originalFetch
})

describe("SOGo inbox lookup", () => {
  it("handles threading and limits fetching to the newest 20 UIDs", async () => {
    jest.mocked(fetch).mockResolvedValueOnce(
      response({
        threaded: true,
        uids: [
          ["uid", "level", "first"],
          ...Array.from({ length: 30 }, (_, index) => [index + 1, 0, 0])
        ]
      })
    )

    const { uids } = await searchInbox(
      host,
      "user@example.com",
      "alias@example.com"
    )
    expect(uids).toEqual(Array.from({ length: 20 }, (_, index) => 30 - index))
  })
  it("handles an empty mailbox", async () => {
    jest.mocked(fetch).mockResolvedValueOnce(response({ uids: [] }))
    await expect(
      searchInbox(host, "user@example.com", "alias@example.com")
    ).resolves.toMatchObject({ uids: [] })
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it.each([{ uids: ["../other"] }, { uids: [null] }, { unexpected: [] }])(
    "rejects malformed message lists: %p",
    async (data) => {
      jest.mocked(fetch).mockResolvedValueOnce(response(data))
      await expect(
        searchInbox(host, "user@example.com", "alias@example.com")
      ).rejects.toThrow()
      expect(fetch).toHaveBeenCalledTimes(1)
    }
  )
  it("rejects non-HTTPS hosts and malformed recipients before accessing the session", async () => {
    await expect(
      searchInbox("http://mail.test", "user@example.com", "alias@example.com")
    ).rejects.toThrow("HTTPS")
    await expect(
      searchInbox(host, "user@example.com", "invalid")
    ).rejects.toThrow("email address")
    expect(chrome.cookies.get).not.toHaveBeenCalled()
  })
})
