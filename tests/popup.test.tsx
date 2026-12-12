import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest
} from "@jest/globals"
import { notifications } from "@mantine/notifications"
import type { PropsWithChildren } from "react"
import { type Root, createRoot } from "react-dom/client"
import { Simulate, act } from "react-dom/test-utils"

import {
  type MailcowAlias,
  MailcowSessionError,
  deleteAlias,
  fetchAliases,
  generateAlias
} from "~mailcow"
import IndexPopup from "~popup"
import { DEFAULT_SETTINGS, type Settings } from "~settings"

let mockSettings: Settings | undefined
let mockSettingsLoading: boolean
let mockSiteUrl: string | undefined
const mockWriteText = jest.fn<(text: string) => Promise<void>>()
jest.mock("~useSettings", () => ({
  useSettings: () => ({
    settings: mockSettings ?? DEFAULT_SETTINGS,
    settingsLoading: mockSettingsLoading
  })
}))
jest.mock("~theme", () => ({
  ThemeProvider: ({ children }: PropsWithChildren) => children
}))
jest.mock("~mailcow", () => ({
  ...jest.requireActual<typeof import("~mailcow")>("~mailcow"),
  fetchAliases: jest.fn(),
  deleteAlias: jest.fn(),
  generateAlias: jest.fn()
}))

const host = "https://mail.example.com"
const alias: MailcowAlias = {
  address: "random.words@example.com",
  goto: "user@example.com",
  description: "shop.example.org",
  validity: 0,
  permanent: true,
  created: new Date(2026, 8, 8, 3)
}
const createdAlias = { ...alias, address: "new.words@example.com" }

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

describe("user alias popup", () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    Object.assign(globalThis, {
      IS_REACT_ACT_ENVIRONMENT: true,
      ResizeObserver: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    })
    mockSettings = { host, aliasDomain: "example.com" }
    mockSettingsLoading = false
    mockSiteUrl = "https://shop.example.org/products?item=1"
    Object.assign(chrome.tabs, {
      query: jest.fn(
        (
          _query: chrome.tabs.QueryInfo,
          callback: (tabs: chrome.tabs.Tab[]) => void
        ) => callback([{ url: mockSiteUrl } as chrome.tabs.Tab])
      )
    })
    Object.assign(navigator, { clipboard: { writeText: mockWriteText } })
    mockWriteText.mockReset().mockResolvedValue(undefined)
    jest.mocked(chrome.tabs.create).mockClear()
    jest.mocked(fetchAliases).mockReset().mockResolvedValue([alias])
    jest.mocked(deleteAlias).mockReset().mockResolvedValue(undefined)
    jest.mocked(generateAlias).mockReset().mockResolvedValue(createdAlias)
    jest.spyOn(notifications, "show").mockImplementation(() => {})
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    jest.restoreAllMocks()
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT")
    Reflect.deleteProperty(globalThis, "ResizeObserver")
    Reflect.deleteProperty(navigator, "clipboard")
  })

  async function render() {
    await act(async () => root.render(<IndexPopup />))
  }

  async function clickDelete() {
    const button = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete"]'
    )!
    expect(button.disabled).toBe(false)
    await act(async () => button.click())
  }

  function generateButton() {
    return Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === "Generate Alias"
    )!
  }

  async function enterDescription(note: string) {
    const input = container.querySelector("input")!
    await act(async () => {
      input.value = note
      Simulate.change(input)
    })
    return input
  }

  it("lists aliases with only a host configured and deletes by address", async () => {
    mockSettings = { ...DEFAULT_SETTINGS, host }
    await render()

    expect(fetchAliases).toHaveBeenCalledWith(host)
    expect(container.textContent).toContain(alias.address)
    expect(container.textContent).toContain(alias.goto)
    expect(container.querySelector('[aria-label="Disable"]')).toBeNull()
    expect(generateButton().disabled).toBe(true)

    await clickDelete()

    expect(deleteAlias).toHaveBeenCalledWith(host, alias.address)
    expect(container.textContent).not.toContain(alias.address)
    expect(container.textContent).toContain(
      "No aliases found for this mailbox."
    )
  })

  it("renders HTML in Mailcow alias fields as text", async () => {
    const payload = '<img src="x" onerror="alert(1)">'
    jest
      .mocked(fetchAliases)
      .mockResolvedValueOnce([
        { ...alias, address: payload, goto: payload, description: payload }
      ])
    await render()

    const row = container.querySelector("tbody tr")!
    expect(row.textContent?.split(payload)).toHaveLength(4)
    expect(row.querySelector("img, script, [onerror]")).toBeNull()
  })

  it("renders HTML in Mailcow errors as text", async () => {
    const payload = '<img src="x" onerror="alert(1)">'
    jest.mocked(fetchAliases).mockRejectedValueOnce(new Error(payload))
    await render()

    expect(container.textContent).toContain(payload)
    expect(container.querySelector("img, script, [onerror]")).toBeNull()
  })

  it.each([
    ["", "shop.example.org"],
    ["   ", "shop.example.org"],
    ["  Shopping  ", "shop.example.org - Shopping"]
  ])("creates an alias with description %p", async (note, description) => {
    jest.mocked(generateAlias).mockResolvedValueOnce({
      ...createdAlias,
      description
    })
    await render()
    const input = await enterDescription(note)
    await act(async () => generateButton().click())

    expect(generateAlias).toHaveBeenCalledWith(host, {
      domain: "example.com",
      description,
      validityHours: undefined
    })
    expect(jest.mocked(generateAlias).mock.calls[0][1]).not.toHaveProperty(
      "validity"
    )
    expect(container.textContent).toContain(createdAlias.address)
    expect(container.textContent).toContain(description)
    expect(container.textContent).toContain(alias.address)
    expect(input.value).toBe("")
    expect(mockWriteText).toHaveBeenCalledWith(createdAlias.address)
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Alias created and copied",
        color: "green"
      })
    )
    expect(generateButton().disabled).toBe(false)
  })

  it("creates aliases for HTTP websites too", async () => {
    mockSiteUrl = "http://shop.example.org:8080/path?query=1"
    await render()
    await act(async () => generateButton().click())
    expect(generateAlias).toHaveBeenCalledWith(host, {
      domain: "example.com",
      description: "shop.example.org",
      validityHours: undefined
    })
  })

  it("creates an alias with the configured duration", async () => {
    mockSettings = { ...mockSettings!, aliasValidityHours: 24 }
    await render()
    await act(async () => generateButton().click())

    expect(generateAlias).toHaveBeenCalledWith(host, {
      domain: "example.com",
      description: "shop.example.org",
      validityHours: 24
    })
    expect(container.textContent).toContain(createdAlias.address)
    expect(mockWriteText).toHaveBeenCalledWith(createdAlias.address)
  })

  it.each([
    undefined,
    "about:blank",
    "chrome://extensions/",
    "file:///tmp/page.html"
  ])(
    "disables creation when the current tab is not a website: %p",
    async (url) => {
      mockSiteUrl = url
      await render()
      expect(generateButton().disabled).toBe(true)
      await act(async () => generateButton().click())

      expect(generateAlias).not.toHaveBeenCalled()
      expect(container.textContent).toContain(alias.address)
    }
  )

  it.each([new Error("Request failed"), new MailcowSessionError()])(
    "allows retry after alias creation fails: %p",
    async (error) => {
      jest.mocked(generateAlias).mockRejectedValueOnce(error)
      await render()
      const input = await enterDescription("Shopping")
      await act(async () => generateButton().click())

      expect(container.textContent).not.toContain(createdAlias.address)
      expect(input.value).toBe("Shopping")
      expect(mockWriteText).not.toHaveBeenCalled()
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Could not create alias",
          message: error.message
        })
      )
      if (error instanceof MailcowSessionError)
        expect(chrome.tabs.create).toHaveBeenCalledWith(
          { url: host },
          expect.any(Function)
        )
      else expect(chrome.tabs.create).not.toHaveBeenCalled()

      expect(generateButton().disabled).toBe(false)
      await act(async () => generateButton().click())
      expect(container.textContent).toContain(createdAlias.address)
    }
  )

  it("keeps the created alias available when clipboard access fails", async () => {
    mockWriteText.mockRejectedValueOnce(new Error("Clipboard unavailable"))
    await render()
    const input = await enterDescription("Shopping")
    await act(async () => generateButton().click())

    expect(container.textContent).toContain(createdAlias.address)
    expect(input.value).toBe("")
    expect(generateAlias).toHaveBeenCalledTimes(1)
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Alias created, but copying failed",
        color: "yellow"
      })
    )
    expect(generateButton().disabled).toBe(false)
  })

  it("prevents duplicate submissions and ignores creation results after switching hosts", async () => {
    let resolveCreation: (alias: MailcowAlias) => void
    jest.mocked(generateAlias).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreation = resolve
      })
    )
    await render()
    await act(async () => generateButton().click())
    expect(generateButton().disabled).toBe(true)
    await act(async () => generateButton().click())
    expect(generateAlias).toHaveBeenCalledTimes(1)

    mockSettings = { ...mockSettings!, host: "https://other.example.com" }
    jest.mocked(fetchAliases).mockResolvedValueOnce([])
    await render()
    await act(async () => resolveCreation(createdAlias))

    expect(container.textContent).not.toContain(createdAlias.address)
    expect(mockWriteText).not.toHaveBeenCalled()
    expect(notifications.show).not.toHaveBeenCalled()
    expect(generateButton().disabled).toBe(false)
  })

  it("waits for settings before fetching aliases", async () => {
    mockSettingsLoading = true
    await render()
    expect(fetchAliases).not.toHaveBeenCalled()

    mockSettingsLoading = false
    await render()
    expect(fetchAliases).toHaveBeenCalledWith(host)
    expect(container.textContent).toContain(alias.address)
  })

  it.each([undefined, DEFAULT_SETTINGS])(
    "opens setup for %p",
    async (settings) => {
      mockSettings = settings
      await render()

      expect(fetchAliases).not.toHaveBeenCalled()
      expect(container.querySelector('a[href="/options.html"]')).not.toBeNull()
    }
  )

  it("offers the configured Mailcow login when the session expires", async () => {
    jest.mocked(fetchAliases).mockRejectedValueOnce(new MailcowSessionError())
    await render()

    expect(chrome.tabs.create).toHaveBeenCalledWith(
      { url: host },
      expect.any(Function)
    )
    expect(container.textContent).toContain("Your Mailcow session has expired")
    expect(container.querySelector("a")?.getAttribute("href")).toBe(host)
    expect(container.querySelector("a")?.textContent).toBe("Sign in to Mailcow")
  })

  it("shows network failures without treating them as an expired session", async () => {
    jest
      .mocked(fetchAliases)
      .mockRejectedValueOnce(new Error("Mailcow returned HTTP 500"))
    await render()

    expect(container.textContent).toContain("Mailcow returned HTTP 500")
    expect(chrome.tabs.create).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain("Sign in to Mailcow")
  })

  it("ignores a late response after switching Mailcow hosts", async () => {
    let resolveOldRequest: (aliases: MailcowAlias[]) => void
    jest.mocked(fetchAliases).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOldRequest = resolve
      })
    )
    await render()

    mockSettings = { ...DEFAULT_SETTINGS, host: "https://other.example.com" }
    jest.mocked(fetchAliases).mockResolvedValueOnce([])
    await render()
    await act(async () => resolveOldRequest([alias]))

    expect(fetchAliases).toHaveBeenLastCalledWith(mockSettings.host)
    expect(container.textContent).not.toContain(alias.address)
    expect(container.textContent).toContain(
      "No aliases found for this mailbox."
    )
  })

  it.each([new Error("Failed to delete alias"), new MailcowSessionError()])(
    "keeps the alias and allows retry after deletion fails: %p",
    async (failure) => {
      jest.mocked(deleteAlias).mockRejectedValueOnce(failure)
      await render()
      await clickDelete()
      if (failure instanceof MailcowSessionError)
        expect(chrome.tabs.create).toHaveBeenCalledWith(
          { url: host },
          expect.any(Function)
        )
      else expect(chrome.tabs.create).not.toHaveBeenCalled()

      expect(container.textContent).toContain(alias.address)
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Error deleting alias",
          color: "red"
        })
      )

      await clickDelete()
      expect(container.textContent).not.toContain(alias.address)
    }
  )
  it("shows setup guidance without fetching for an HTTP Mailcow host", async () => {
    mockSettings = {
      host: "http://mail.example.com",
      aliasDomain: "example.com"
    }
    await render()
    expect(fetchAliases).not.toHaveBeenCalled()
    expect(container.textContent).toContain("HTTPS")
    expect(container.querySelector('a[href="/options.html"]')).not.toBeNull()
  })

  it.each([
    { permanent: true, validity: 0, expired: false },
    { permanent: false, validity: 2000000001, expired: false },
    { permanent: false, validity: 2000000000, expired: true },
    { permanent: false, validity: 0, expired: true }
  ])(
    "styles normalized alias expiration: %p",
    async ({ permanent, validity, expired }) => {
      jest.spyOn(Date, "now").mockReturnValue(2000000000000)
      jest
        .mocked(fetchAliases)
        .mockResolvedValueOnce([{ ...alias, permanent, validity }])
      await render()
      const address = Array.from(container.querySelectorAll("td div")).find(
        (element) => element.textContent === alias.address
      )!
      expect(getComputedStyle(address).textDecoration).toBe(
        expired ? "line-through" : "none"
      )
    }
  )
  it.each(["success", "failure"])(
    "ignores creation %s after A → B → A while a new request is pending",
    async (result) => {
      const oldRequest = deferred<MailcowAlias>()
      const newRequest = deferred<MailcowAlias>()
      jest
        .mocked(generateAlias)
        .mockReturnValueOnce(oldRequest.promise)
        .mockReturnValueOnce(newRequest.promise)
      await render()
      await enterDescription("Retained note")
      await act(async () => {
        generateButton().click()
        generateButton().click()
      })
      expect(generateAlias).toHaveBeenCalledTimes(1)
      mockSettings = { ...mockSettings!, host: "https://other.example.com" }
      await render()
      mockSettings = { ...mockSettings!, host }
      await render()
      await act(async () => generateButton().click())
      await act(async () => {
        if (result === "success") oldRequest.resolve(createdAlias)
        else oldRequest.reject(new MailcowSessionError())
      })
      expect(generateButton().disabled).toBe(true)
      expect(container.textContent).not.toContain(createdAlias.address)
      expect(mockWriteText).not.toHaveBeenCalled()
      expect(notifications.show).not.toHaveBeenCalled()
      expect(chrome.tabs.create).not.toHaveBeenCalled()
      expect(container.querySelector("input")!.value).toBe("Retained note")
      await act(async () => newRequest.resolve(createdAlias))
      expect(container.textContent).toContain(createdAlias.address)
      expect(generateButton().disabled).toBe(false)
    }
  )

  it.each(["success", "failure"])(
    "ignores creation %s after unmount",
    async (result) => {
      const request = deferred<MailcowAlias>()
      jest.mocked(generateAlias).mockReturnValueOnce(request.promise)
      await render()
      await act(async () => generateButton().click())
      await act(async () => root.unmount())
      await act(async () => {
        if (result === "success") request.resolve(createdAlias)
        else request.reject(new MailcowSessionError())
      })
      expect(mockWriteText).not.toHaveBeenCalled()
      expect(notifications.show).not.toHaveBeenCalled()
      expect(chrome.tabs.create).not.toHaveBeenCalled()
    }
  )

  it.each([
    "switch success",
    "switch failure",
    "unmount success",
    "unmount failure"
  ])("suppresses delayed clipboard notifications after %s", async (change) => {
    const copy = deferred<void>()
    mockWriteText.mockReturnValueOnce(copy.promise)
    await render()
    await act(async () => generateButton().click())
    expect(container.textContent).toContain(createdAlias.address)
    if (change.startsWith("unmount")) await act(async () => root.unmount())
    else {
      mockSettings = { ...mockSettings!, host: "https://other.example.com" }
      await render()
      mockSettings = { ...mockSettings!, host }
      await render()
    }
    await act(async () => {
      if (change.endsWith("success")) copy.resolve()
      else copy.reject(new Error("Copy failed"))
    })
    expect(notifications.show).not.toHaveBeenCalled()
    expect(generateAlias).toHaveBeenCalledTimes(1)
  })

  it("ignores alias loading after A → B → A", async () => {
    const request = deferred<MailcowAlias[]>()
    jest.mocked(fetchAliases).mockReturnValueOnce(request.promise)
    await render()
    mockSettings = { ...mockSettings!, host: "https://other.example.com" }
    await render()
    mockSettings = { ...mockSettings!, host }
    jest.mocked(fetchAliases).mockResolvedValueOnce([])
    await render()
    await act(async () => request.resolve([alias]))
    expect(container.textContent).not.toContain(alias.address)
  })

  it.each(["success", "failure"])(
    "ignores stale deletion %s after A → B → A",
    async (result) => {
      const oldRequest = deferred<void>()
      const newRequest = deferred<void>()
      jest
        .mocked(deleteAlias)
        .mockReturnValueOnce(oldRequest.promise)
        .mockReturnValueOnce(newRequest.promise)
      await render()
      await act(async () => {
        const button = container.querySelector<HTMLButtonElement>(
          '[aria-label="Delete"]'
        )!
        button.click()
        button.click()
      })
      expect(deleteAlias).toHaveBeenCalledTimes(1)
      mockSettings = { ...mockSettings!, host: "https://other.example.com" }
      await render()
      mockSettings = { ...mockSettings!, host }
      await render()
      await clickDelete()
      await act(async () => {
        if (result === "success") oldRequest.resolve()
        else oldRequest.reject(new Error("Delete failed"))
      })
      expect(container.textContent).toContain(alias.address)
      expect(
        container.querySelector<HTMLButtonElement>('[aria-label="Delete"]')!
          .disabled
      ).toBe(true)
      expect(notifications.show).not.toHaveBeenCalled()
      await act(async () => newRequest.resolve())
      expect(container.textContent).not.toContain(alias.address)
      expect(container.textContent).toContain(
        "No aliases found for this mailbox."
      )
    }
  )

  it.each(["success", "failure"])(
    "ignores deletion %s after unmount",
    async (result) => {
      const request = deferred<void>()
      jest.mocked(deleteAlias).mockReturnValueOnce(request.promise)
      await render()
      await clickDelete()
      await act(async () => root.unmount())
      await act(async () => {
        if (result === "success") request.resolve()
        else request.reject(new Error("Delete failed"))
      })
      expect(notifications.show).not.toHaveBeenCalled()
    }
  )

  it("keeps sorting, copy actions, and independent deletion available", async () => {
    const newer = { ...createdAlias, created: new Date(2026, 9, 1) }
    jest.mocked(fetchAliases).mockResolvedValueOnce([alias, newer])
    const request = deferred<void>()
    jest.mocked(deleteAlias).mockReturnValueOnce(request.promise)
    await render()
    const rows = container.querySelectorAll("tbody tr")
    expect(rows[0].textContent).toContain(newer.address)
    await act(async () =>
      rows[0].querySelector<HTMLButtonElement>('[aria-label="Copy"]')!.click()
    )
    expect(mockWriteText).toHaveBeenCalledWith(newer.address)
    await act(async () =>
      rows[0].querySelector<HTMLButtonElement>('[aria-label="Delete"]')!.click()
    )
    expect(
      rows[1].querySelector<HTMLButtonElement>('[aria-label="Delete"]')!
        .disabled
    ).toBe(false)
    await act(async () =>
      rows[1].querySelector<HTMLButtonElement>('[aria-label="Delete"]')!.click()
    )
    expect(deleteAlias).toHaveBeenCalledTimes(2)
    expect(container.textContent).toContain(newer.address)
    expect(container.textContent).not.toContain(alias.address)
    await act(async () => request.resolve())
    expect(container.textContent).toContain(
      "No aliases found for this mailbox."
    )
  })
})
