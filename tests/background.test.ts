import { beforeEach, describe, expect, it, jest } from "@jest/globals"

import { MailcowSessionError, generateAlias } from "~mailcow"
import type { Settings } from "~settings"

const mockGet = jest.fn<(key: string) => Promise<Settings | undefined>>()
const mockSet = jest.fn<(key: string, value: unknown) => Promise<void>>()
jest.mock("@plasmohq/storage", () => ({
  Storage: class {
    get(key: string) {
      return mockGet(key)
    }
    set(key: string, value: unknown) {
      return mockSet(key, value)
    }
  }
}))
jest.mock("~mailcow", () => ({
  ...jest.requireActual<typeof import("~mailcow")>("~mailcow"),
  generateAlias: jest.fn()
}))

// The shared browser mock does not provide the context-menu API.
Object.assign(chrome, {
  notifications: { create: jest.fn() },
  contextMenus: { create: jest.fn(), onClicked: { addListener: jest.fn() } }
})
require("~background")

const onInstalled = jest.mocked(chrome.runtime.onInstalled.addListener).mock
  .calls[0][0]
const onClicked = jest.mocked(chrome.contextMenus.onClicked.addListener).mock
  .calls[0][0]
const settings: Settings = {
  host: "https://mail.example.com",
  aliasDomain: "example.com"
}
const info = {
  menuItemId: "generateAlias",
  editable: false,
  pageUrl: "https://shop.example.org"
}
const tab = {
  id: 42,
  url: "https://shop.example.org/path?query=value"
} as chrome.tabs.Tab

describe("user-session alias generation", () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(chrome.tabs.sendMessage).mockReset()
    jest.mocked(chrome.runtime.getManifest).mockReturnValue({
      manifest_version: 3,
      name: "Mailcow Aliases",
      version: "2.2.0",
      icons: { "128": "icon128.png" }
    })
    jest.mocked(chrome.runtime.getURL).mockImplementation(
      (path) => `chrome-extension://test/${path}`
    )
    mockGet.mockReset().mockResolvedValue(settings)
    mockSet.mockReset().mockResolvedValue(undefined)
    jest.mocked(generateAlias).mockReset().mockResolvedValue({
      address: "random.words@example.com",
      goto: "user@example.com",
      description: "shop.example.org",
      permanent: true,
      validity: 0,
      created: new Date()
    })
  })

  it.each(["http:", "https:"])("creates and copies an alias for a %s website", async (protocol) => {
    await onClicked(info, { ...tab, url: `${protocol}//shop.example.org/path` })

    expect(generateAlias).toHaveBeenCalledWith(settings.host, {
      domain: settings.aliasDomain,
      description: "shop.example.org",
      validityHours: undefined
    })
    expect(jest.mocked(generateAlias).mock.calls[0][1]).not.toHaveProperty(
      "validity"
    )
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      42,
      { message: "copyText", textToCopy: "random.words@example.com" },
      expect.any(Function)
    )
    expect(chrome.tabs.query).not.toHaveBeenCalled()
    expect(chrome.notifications.create).not.toHaveBeenCalled()
  })

  it("notifies the user and opens login when the mailbox session expires", async () => {
    jest.mocked(generateAlias).mockRejectedValueOnce(new MailcowSessionError())
    await onClicked(info, tab)

    expect(chrome.notifications.create).toHaveBeenCalledWith(
      "mailcow-alias-error",
      {
        type: "basic",
        iconUrl: "chrome-extension://test/icon128.png",
        title: "Could not create alias",
        message: "Your Mailcow session has expired. Sign in again."
      },
      expect.any(Function)
    )
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: settings.host })
    expect(chrome.tabs.sendMessage).not.toHaveBeenCalled()
  })

  it("notifies the user of network failures without opening login", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {})
    try {
      jest
        .mocked(generateAlias)
        .mockRejectedValueOnce(new Error("Network unavailable"))
      await onClicked(info, tab)

      expect(chrome.notifications.create).toHaveBeenCalledWith(
        "mailcow-alias-error",
        expect.objectContaining({ message: "Network unavailable" }),
        expect.any(Function)
      )
      expect(chrome.tabs.create).not.toHaveBeenCalled()
      expect(chrome.tabs.sendMessage).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
    }
  })

  it.each([1, 24, 87600])("creates an alias valid for %i hours", async (hours) => {
    mockGet.mockResolvedValueOnce({ ...settings, aliasValidityHours: hours })
    await onClicked(info, tab)

    expect(generateAlias).toHaveBeenCalledWith(settings.host, {
      domain: settings.aliasDomain,
      description: "shop.example.org",
      validityHours: hours
    })
  })

  it.each(["Receiving tab closed", "Could not establish connection. Receiving end does not exist."])("reports delivery error: %s", async (message) => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {})
    const previousError = chrome.runtime.lastError
    try {
      await onClicked(info, tab)
      const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
      if (typeof callback !== "function")
        throw new Error("Missing sendMessage callback")

      Object.assign(chrome.runtime, {
        lastError: { message }
      })
      callback(undefined)
      expect(chrome.notifications.create).toHaveBeenCalledWith(
        "mailcow-alias-copy-error",
        expect.objectContaining({ title: "Alias created, but copying failed", message: expect.stringContaining("random.words@example.com") }),
        expect.any(Function)
      )
      expect(generateAlias).toHaveBeenCalledTimes(1)
    } finally {
      Object.assign(chrome.runtime, { lastError: previousError })
      log.mockRestore()
    }
  })

  it.each([undefined, { copied: false }, { copied: "true" }])(
    "notifies when copying is not acknowledged: %p",
    async (response) => {
      await onClicked(info, tab)
      const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
      if (typeof callback !== "function") throw new Error("Missing callback")
      callback(response)
      expect(chrome.notifications.create).toHaveBeenCalledWith(
        "mailcow-alias-copy-error",
        expect.objectContaining({ title: "Alias created, but copying failed" }),
        expect.any(Function)
      )
      expect(generateAlias).toHaveBeenCalledTimes(1)
    }
  )

  it("accepts successful copying acknowledgement", async () => {
    await onClicked(info, tab)
    const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
    if (typeof callback !== "function") throw new Error("Missing callback")
    callback({ copied: true })
    expect(chrome.notifications.create).not.toHaveBeenCalled()
  })

  it("reports synchronous delivery failure without recreating the alias", async () => {
    jest.mocked(chrome.tabs.sendMessage).mockImplementationOnce(() => {
      throw new Error("Tab closed")
    })
    await onClicked(info, tab)
    expect(chrome.notifications.create).toHaveBeenCalledWith(
      "mailcow-alias-copy-error",
      expect.objectContaining({ title: "Alias created, but copying failed" }),
      expect.any(Function)
    )
    expect(generateAlias).toHaveBeenCalledTimes(1)
  })
  it.each([undefined, { host: settings.host, aliasDomain: "" }])(
    "opens setup for missing configuration: %p",
    async (storedSettings) => {
      mockGet.mockResolvedValueOnce(storedSettings)
      await onClicked(info, tab)

      expect(chrome.runtime.openOptionsPage).toHaveBeenCalled()
      expect(generateAlias).not.toHaveBeenCalled()
    }
  )

  it.each(["about:blank", "invalid URL", "ftp://example.com"])("ignores unsupported page %s", async (url) => {
    await onClicked(info, { ...tab, url })
    expect(generateAlias).not.toHaveBeenCalled()
  })

  it("initializes only the user-session settings on installation", async () => {
    await onInstalled({ reason: "install" } as chrome.runtime.InstalledDetails)

    expect(mockSet).toHaveBeenCalledWith("settings", {
      host: "",
      aliasDomain: ""
    })
    expect(mockSet).toHaveBeenCalledWith("initialSetup", true)
    expect(chrome.runtime.openOptionsPage).toHaveBeenCalled()
  })

  it("rejects an HTTP Mailcow host before generating", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    mockGet.mockResolvedValueOnce({
      ...settings,
      host: "http://mail.example.com"
    })
    await onClicked(info, tab)
    expect(generateAlias).not.toHaveBeenCalled()
    expect(chrome.notifications.create).toHaveBeenCalledWith(
      "mailcow-alias-error",
      expect.objectContaining({ message: expect.stringContaining("HTTPS") }),
      expect.any(Function)
    )
    jest.mocked(console.error).mockRestore()
  })
})
