import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"

import { findSogoCodes, searchInbox } from "~sogo"

const host = "https://mail.example.com"
const inbox = `${host}/SOGo/so/user%40example.com/Mail/0/folderINBOX`
const originalFetch = global.fetch
const columns = ["uid", "To", "From", "RelativeDate"]
const row = (uid: number, recipient = "alias@example.com") => [
  uid,
  [{ email: recipient }],
  [{ email: "login@shop.test" }],
  "10:25"
]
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
  it("uses the session and CSRF cookie, requests recent recipients and handles positional headers", async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(response({ uids: [1, 2], threaded: false }))
      .mockResolvedValueOnce(response([columns, row(1), row(2)]))
      .mockResolvedValueOnce(
        response({
          subject: "Your login code",
          content: "Use 654321 to sign in."
        })
      )
      .mockResolvedValueOnce(
        response({ subject: "Order", content: "Order 123456 has shipped." })
      )
    const codes = await findSogoCodes(
      host,
      "user@example.com",
      "alias@example.com"
    )
    expect(codes).toEqual([
      {
        code: "654321",
        subject: "Your login code",
        sender: "login@shop.test",
        date: "10:25",
        uid: "2"
      }
    ])
    expect(fetch).toHaveBeenNthCalledWith(
      3,
      `${inbox}/2/viewplain`,
      expect.objectContaining({
        credentials: "include",
        redirect: "manual",
        cache: "no-store",
        headers: expect.objectContaining({ "X-XSRF-TOKEN": "csrf-value" })
      })
    )
    const query = JSON.parse(
      jest.mocked(fetch).mock.calls[0][1]!.body as string
    )
    expect(query.sortingAttributes).toMatchObject({
      dry: true,
      noHeaders: true,
      match: "AND"
    })
    expect(query.filters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          searchBy: "to",
          searchInput: "alias@example.com"
        }),
        expect.objectContaining({ searchBy: "date", operator: ">=" })
      ])
    )
    expect(chrome.cookies.get).toHaveBeenCalledWith(
      { url: `${host}/SOGo/`, name: "XSRF-TOKEN" },
      expect.any(Function)
    )
  })

  it("does not read messages for substring recipient matches", async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(response({ uids: [1] }))
      .mockResolvedValueOnce(
        response([columns, row(1, "other-alias@example.com")])
      )
    await expect(
      findSogoCodes(host, "user@example.com", "alias@example.com")
    ).resolves.toEqual([])
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe("Inbox search", () => {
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
