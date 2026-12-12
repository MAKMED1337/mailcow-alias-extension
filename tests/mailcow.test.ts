import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"

import {
  type MailcowAlias,
  MailcowSessionError,
  deleteAlias,
  detectMailcowAccount,
  fetchAliases,
  fetchMailboxNames,
  generateAlias,
  mailcowJson
} from "~mailcow"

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

function apiResponse(data: unknown): Response {
  return jsonResponse({ json: async () => data })
}

describe("Mailcow client", () => {
  beforeEach(() => {
    jest.useFakeTimers()
    global.fetch = jest.fn<typeof fetch>()
  })

  afterEach(() => {
    expect(jest.getTimerCount()).toBe(0)
    jest.useRealTimers()
    global.fetch = originalFetch
  })

  it.each(["Ada van Rossum", "van Rossum, Ada"])(
    "reads the mailbox display name %s",
    async (name) => {
      const username = "ada@example.org"
      jest.mocked(fetch).mockResolvedValueOnce(apiResponse({ username, name }))
      expect(await fetchMailboxNames(host, username)).toEqual({
        first: "Ada",
        last: "van Rossum"
      })
      expect(fetch).toHaveBeenCalledWith(
        host + "/api/v1/get/mailbox/ada%40example.org",
        expect.anything()
      )
    }
  )
  it.each(["Ada", "ada@example.org", ""])(
    "skips ambiguous display names %s",
    async (name) => {
      const username = "ada@example.org"
      jest.mocked(fetch).mockResolvedValueOnce(apiResponse({ username, name }))
      expect(await fetchMailboxNames(host, username)).toBeUndefined()
    }
  )
  it("uses session cookies without an API key and accepts a trailing slash", async () => {
    jest.mocked(fetch).mockResolvedValueOnce(jsonResponse())

    await expect(mailcowJson(`${host}/`, path)).resolves.toEqual([])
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

    await mailcowJson(host, "/api/v1/add/time_limited_alias", {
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

    await expect(mailcowJson(host, path)).rejects.toBeInstanceOf(
      MailcowSessionError
    )
  })

  it("reports other HTTP failures", async () => {
    jest
      .mocked(fetch)
      .mockResolvedValueOnce(jsonResponse({ ok: false, status: 500 }))

    await expect(mailcowJson(host, path)).rejects.toThrow(
      "Mailcow returned HTTP 500"
    )
  })

  it("propagates network errors", async () => {
    const error = new TypeError("Failed to fetch")
    jest.mocked(fetch).mockRejectedValueOnce(error)

    await expect(mailcowJson(host, path)).rejects.toBe(error)
  })

  it.each(["JSON", "HTML"])(
    "aborts a stalled %s response body after ten seconds",
    async (format) => {
      const error = new DOMException("The operation was aborted", "AbortError")
      jest.mocked(fetch).mockImplementationOnce(async (_url, init) => {
        const readBody = () =>
          new Promise<never>((_resolve, reject) => {
            init!.signal!.addEventListener("abort", () => reject(error))
          })
        return jsonResponse({ json: readBody, text: readBody })
      })

      const request =
        format === "JSON" ? mailcowJson(host, path) : detectMailcowAccount(host)
      const result = expect(request).rejects.toBe(error)
      await jest.advanceTimersByTimeAsync(10000)
      await result
      expect(jest.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true)
    }
  )

  describe("mailbox detection", () => {
    it.each([
      '<b class="username-lia"> user&amp;tag@Example.com </b>',
      "<b id='account' class='extra username-lia'>user&amp;tag@Example.com <span>(admin)</span></b>"
    ])("reads the mailbox from the user-page header: %s", async (html) => {
      jest.mocked(fetch).mockResolvedValueOnce(
        jsonResponse({
          headers: new Headers({ "Content-Type": "text/html" }),
          text: async () => html
        })
      )

      await expect(detectMailcowAccount(host)).resolves.toEqual({
        username: "user&tag@Example.com",
        primaryDomain: "example.com"
      })
      expect(fetch).toHaveBeenCalledWith(
        `${host}/user`,
        expect.objectContaining({ credentials: "include" })
      )
    })

    it.each([
      '<form><input name="login_user" /></form>',
      '<b class="username-lia">admin</b>',
      '<b class="username-lia">user@</b>'
    ])("requires a signed-in mailbox: %s", async (html) => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(jsonResponse({ text: async () => html }))

      await expect(detectMailcowAccount(host)).rejects.toBeInstanceOf(
        MailcowSessionError
      )
    })
  })

  describe("user aliases", () => {
    const aliasResponse = {
      address: "random.words@example.com",
      goto: "user@example.com",
      description: "https://shop.example.org",
      validity: "0",
      permanent: "1",
      created: "2026-09-08 03:00:00"
    }
    const alias: MailcowAlias = {
      ...aliasResponse,
      validity: 0,
      permanent: true,
      created: new Date(2026, 8, 8, 3)
    }
    const options = {
      domain: "example.com",
      description: alias.description,
      validityHours: 24
    }

    it("converts alias creation timestamps to dates at the API boundary", async () => {
      jest.mocked(fetch).mockResolvedValueOnce(apiResponse([aliasResponse]))

      await expect(fetchAliases(host)).resolves.toEqual([alias])
      expect(fetch).toHaveBeenCalledWith(
        `${host}/api/v1/get/time_limited_aliases`,
        expect.objectContaining({ credentials: "include" })
      )
    })

    it("rejects invalid creation dates before returning domain objects", async () => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(
          apiResponse([{ ...aliasResponse, created: "invalid date" }])
        )

      await expect(fetchAliases(host)).rejects.toThrow(
        "Mailcow returned an invalid alias creation date"
      )
    })

    it.each([{ data: {} }, { data: [] }])(
      "accepts an empty alias list: $data",
      async ({ data }) => {
        jest.mocked(fetch).mockResolvedValueOnce(apiResponse(data))

        await expect(fetchAliases(host)).resolves.toEqual([])
      }
    )

    it.each([
      { data: null },
      { data: { type: "error" } },
      { data: [{ type: "danger" }] }
    ])("rejects an invalid alias list: $data", async ({ data }) => {
      jest.mocked(fetch).mockResolvedValueOnce(apiResponse(data))

      await expect(fetchAliases(host)).rejects.toThrow(
        "Mailcow did not return aliases"
      )
    })

    it.each([
      [true, true],
      [false, false],
      [1, true],
      [0, false],
      ["1", true],
      ["0", false]
    ])("normalizes permanence %p", async (permanent, expected) => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse([{ ...aliasResponse, permanent }]))
      await expect(fetchAliases(host)).resolves.toEqual([
        { ...alias, permanent: expected }
      ])
    })

    it.each([0, "0", 1788840000, "1788840000", "1788840000.5"])(
      "normalizes expiration %p to epoch seconds",
      async (validity) => {
        jest
          .mocked(fetch)
          .mockResolvedValueOnce(
            apiResponse([{ ...aliasResponse, validity, permanent: "0" }])
          )
        await expect(fetchAliases(host)).resolves.toEqual([
          { ...alias, validity: Number(validity), permanent: false }
        ])
      }
    )

    it.each([
      { address: null },
      { address: "" },
      { address: "   " },
      { goto: {} },
      { goto: undefined },
      { goto: "" },
      { description: [] },
      { description: null },
      { description: undefined },
      { created: 1788840000 },
      { created: null },
      { permanent: "true" },
      { permanent: "false" },
      { permanent: 2 },
      { permanent: null },
      { permanent: undefined },
      { permanent: {} },
      { validity: null },
      { validity: undefined },
      { validity: true },
      { validity: "" },
      { validity: " " },
      { validity: "tomorrow" },
      { validity: -1 },
      { validity: "-1" },
      { validity: Infinity },
      { validity: "Infinity" },
      { validity: "1e999" },
      { validity: NaN },
      { validity: [] },
      { validity: "0x10" }
    ])("rejects malformed consumed fields: %p", async (fields) => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse([{ ...aliasResponse, ...fields }]))
      await expect(fetchAliases(host)).rejects.toThrow("Mailcow")
    })

    it("allows an empty description and excludes unconsumed server fields", async () => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(
          apiResponse([
            { ...aliasResponse, description: "", extra: { nested: true } }
          ])
        )
      await expect(fetchAliases(host)).resolves.toEqual([
        { ...alias, description: "" }
      ])
    })

    it("rejects malformed JSON and clears the request timeout", async () => {
      jest.mocked(fetch).mockResolvedValueOnce(
        jsonResponse({
          json: async () => {
            throw new SyntaxError("Invalid JSON")
          }
        })
      )
      await expect(fetchAliases(host)).rejects.toThrow("Invalid JSON")
    })

    it("creates an alias and finds its address without reusing an existing match", async () => {
      const existing = {
        ...aliasResponse,
        address: "existing.words@example.com"
      }
      const unrelated = {
        ...aliasResponse,
        address: "unrelated.words@example.com",
        description: "another site"
      }
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse([existing]))
        .mockResolvedValueOnce(apiResponse([{ type: "success" }]))
        .mockResolvedValueOnce(
          apiResponse([existing, unrelated, aliasResponse])
        )

      await expect(generateAlias(host, options)).resolves.toEqual(alias)
      expect(fetch).toHaveBeenNthCalledWith(
        2,
        `${host}/api/v1/add/time_limited_alias`,
        expect.objectContaining({
          method: "POST",
          credentials: "include",
          body: JSON.stringify({
            domain: options.domain,
            description: options.description,
            permanent: false,
            validity: 24
          })
        })
      )
    })

    it.each([undefined, 1, 24, 87600])(
      "derives request lifetime fields for %p hours",
      async (validityHours) => {
        jest
          .mocked(fetch)
          .mockResolvedValueOnce(apiResponse([]))
          .mockResolvedValueOnce(apiResponse([{ type: "success" }]))
          .mockResolvedValueOnce(apiResponse([aliasResponse]))
        await generateAlias(host, { ...options, validityHours })
        const body = JSON.parse(
          jest.mocked(fetch).mock.calls[1][1]!.body as string
        )
        expect(body).toEqual({
          domain: options.domain,
          description: options.description,
          ...(validityHours === undefined
            ? { permanent: true }
            : { permanent: false, validity: validityHours })
        })
        expect(body).not.toHaveProperty("validityHours")
      }
    )

    it.each([0, -1, NaN, Infinity])(
      "rejects invalid lifetime %p before any requests",
      async (validityHours) => {
        await expect(
          generateAlias(host, { ...options, validityHours })
        ).rejects.toThrow("positive, finite")
        expect(fetch).not.toHaveBeenCalled()
      }
    )

    it.each([
      null,
      {},
      [],
      [null],
      [{ type: "danger" }],
      [{ type: "success" }, { type: "danger" }]
    ])("rejects unsuccessful mutation responses: %p", async (response) => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse([]))
        .mockResolvedValueOnce(apiResponse(response))
      await expect(generateAlias(host, options)).rejects.toThrow(
        "Failed to generate alias"
      )
      expect(fetch).toHaveBeenCalledTimes(2)
      jest.mocked(fetch).mockResolvedValueOnce(apiResponse(response))
      await expect(deleteAlias(host, alias.address)).rejects.toThrow(
        "Failed to delete alias"
      )
    })

    it("does not retry a creation POST after a network failure", async () => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse([]))
        .mockRejectedValueOnce(new TypeError("Network failed"))
      await expect(generateAlias(host, options)).rejects.toThrow(
        "Network failed"
      )
      expect(fetch).toHaveBeenCalledTimes(2)
    })

    it("creates the first alias when Mailcow returns an empty object", async () => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse({}))
        .mockResolvedValueOnce(apiResponse([{ type: "success" }]))
        .mockResolvedValueOnce(apiResponse([aliasResponse]))

      await expect(generateAlias(host, options)).resolves.toEqual(alias)
    })

    it("stops when Mailcow refuses creation", async () => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse({}))
        .mockResolvedValueOnce(
          apiResponse([{ type: "danger", msg: "access_denied" }])
        )

      await expect(generateAlias(host, options)).rejects.toThrow(
        "Failed to generate alias"
      )
      expect(fetch).toHaveBeenCalledTimes(2)
    })

    it.each([
      { aliases: [] },
      {
        aliases: [
          aliasResponse,
          { ...aliasResponse, address: "another.words@example.com" }
        ]
      },
      { aliases: [{ ...aliasResponse, address: "random.words@another.com" }] }
    ])(
      "rejects a missing or ambiguous created alias: $aliases",
      async ({ aliases }) => {
        jest
          .mocked(fetch)
          .mockResolvedValueOnce(apiResponse({}))
          .mockResolvedValueOnce(apiResponse([{ type: "success" }]))
          .mockResolvedValueOnce(apiResponse(aliases))

        await expect(generateAlias(host, options)).rejects.toThrow(
          "Alias was created but could not be uniquely identified"
        )
      }
    )

    it("deletes a user alias by address", async () => {
      jest
        .mocked(fetch)
        .mockResolvedValueOnce(apiResponse([{ type: "success" }]))

      await expect(deleteAlias(host, alias.address)).resolves.toBeUndefined()
      expect(fetch).toHaveBeenCalledWith(
        `${host}/api/v1/delete/time_limited_alias`,
        expect.objectContaining({
          method: "POST",
          credentials: "include",
          body: JSON.stringify([alias.address])
        })
      )
    })

    it.each([
      { data: null },
      { data: {} },
      { data: [] },
      { data: [{ type: "danger" }] }
    ])(
      "does not report a failed deletion as successful: $data",
      async ({ data }) => {
        jest.mocked(fetch).mockResolvedValueOnce(apiResponse(data))

        await expect(deleteAlias(host, alias.address)).rejects.toThrow(
          "Failed to delete alias"
        )
      }
    )
  })
})
