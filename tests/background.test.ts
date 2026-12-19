import { beforeEach, describe, expect, it, jest } from "@jest/globals"

import { MailcowSessionError, fetchMailboxNames, generateAlias } from "~mailcow"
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
  fetchMailboxNames: jest.fn(),
  generateAlias: jest.fn()
}))

// The shared browser mock does not provide the context-menu API.
Object.assign(chrome, {
  windows: { create: jest.fn() },
  notifications: { create: jest.fn() },
  contextMenus: {
    removeAll: jest.fn(),
    create: jest.fn(),
    onClicked: { addListener: jest.fn() }
  }
})
require("~background")
const startupMenuCalls = jest.mocked(chrome.contextMenus.create).mock.calls
  .length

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
    jest
      .mocked(chrome.contextMenus.removeAll)
      .mockReset()
      .mockImplementation((callback) => callback?.())
    jest.mocked(chrome.tabs.sendMessage).mockReset()
    jest.mocked(chrome.runtime.getManifest).mockReturnValue({
      manifest_version: 3,
      name: "Mailcow Aliases",
      version: "2.2.0",
      icons: { "128": "icon128.png" }
    })
    jest
      .mocked(chrome.runtime.getURL)
      .mockImplementation((path) => `chrome-extension://test/${path}`)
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

  it("still copies when the frame cannot be reached", async () => {
    jest.mocked(chrome.tabs.sendMessage).mockImplementationOnce(() => {
      throw new Error("Frame unavailable")
    })
    await onClicked({ ...info, editable: true, frameId: 7 }, tab)
    expect(chrome.tabs.sendMessage).toHaveBeenCalledTimes(2)
    expect(chrome.tabs.sendMessage).toHaveBeenLastCalledWith(
      42,
      { message: "copyText", textToCopy: "random.words@example.com" },
      expect.any(Function)
    )
  })

  it("binds insertion to the clicked frame and still copies", async () => {
    const pending = onClicked({ ...info, editable: true, frameId: 7 }, tab)
    await Promise.resolve()
    const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
    if (typeof callback !== "function") throw new Error("Missing callback")
    callback({ token: "field" })
    await pending
    expect(fetchMailboxNames).not.toHaveBeenCalled()
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      42,
      {
        message: "insertAlias",
        token: "field",
        value: "random.words@example.com"
      },
      { frameId: 7 },
      expect.any(Function)
    )
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ message: "copyText" }),
      expect.any(Function)
    )
  })

  it("requests the mailbox display name only for the name action", async () => {
    const names = { first: "Ada", last: "Lovelace" }
    jest.mocked(fetchMailboxNames).mockResolvedValueOnce(names)
    const pending = onClicked(
      {
        ...info,
        menuItemId: "generateAliasWithName",
        editable: true,
        frameId: 7
      },
      tab
    )
    await Promise.resolve()
    const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
    if (typeof callback !== "function") throw new Error("Missing callback")
    callback({ token: "field" })
    await pending
    expect(fetchMailboxNames).toHaveBeenCalledWith(
      settings.host,
      "user@example.com"
    )
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      42,
      {
        message: "insertAlias",
        names,
        token: "field",
        value: "random.words@example.com"
      },
      { frameId: 7 },
      expect.any(Function)
    )
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      42,
      expect.objectContaining({ message: "copyText" }),
      expect.any(Function)
    )
  })

  it.each(["http:", "https:"])(
    "creates and copies an alias for a %s website",
    async (protocol) => {
      await onClicked(info, {
        ...tab,
        url: `${protocol}//shop.example.org/path`
      })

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
    }
  )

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
    expect(chrome.tabs.create).toHaveBeenCalledWith(
      { url: settings.host },
      expect.any(Function)
    )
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

  it.each([1, 24, 87600])(
    "creates an alias valid for %i hours",
    async (hours) => {
      mockGet.mockResolvedValueOnce({ ...settings, aliasValidityHours: hours })
      await onClicked(info, tab)

      expect(generateAlias).toHaveBeenCalledWith(settings.host, {
        domain: settings.aliasDomain,
        description: "shop.example.org",
        validityHours: hours
      })
    }
  )

  it.each([
    "Receiving tab closed",
    "Could not establish connection. Receiving end does not exist."
  ])("reports delivery error: %s", async (message) => {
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
        expect.objectContaining({
          title: "Alias created, but copying failed",
          message: expect.stringContaining("random.words@example.com")
        }),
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

  it.each(["about:blank", "invalid URL", "ftp://example.com"])(
    "ignores unsupported page %s",
    async (url) => {
      await onClicked(info, { ...tab, url })
      expect(generateAlias).not.toHaveBeenCalled()
    }
  )

  it("opens onboarding without overwriting settings on installation", async () => {
    await onInstalled({ reason: "install" } as chrome.runtime.InstalledDetails)

    expect(mockSet).not.toHaveBeenCalledWith("settings", expect.anything())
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
  it("does not create menus on background startup", () => {
    expect(startupMenuCalls).toBe(0)
  })

  it.each(["install", "update"])(
    "registers website-only menus on %s",
    async (reason) => {
      await onInstalled({ reason } as chrome.runtime.InstalledDetails)
      expect(chrome.contextMenus.removeAll).toHaveBeenCalledTimes(1)
      expect(chrome.contextMenus.create).toHaveBeenCalledWith(
        {
          id: "generateAlias",
          title: "Generate Alias",
          contexts: ["all"],
          documentUrlPatterns: ["http://*/*", "https://*/*"]
        },
        expect.any(Function)
      )
      expect(mockSet).not.toHaveBeenCalledWith("settings", expect.anything())
      if (reason === "update") {
        expect(mockSet).not.toHaveBeenCalled()
        expect(chrome.runtime.openOptionsPage).not.toHaveBeenCalled()
      }
    }
  )

  it("handles settings-read failures before creation", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {})
    mockGet.mockRejectedValueOnce(new Error("Storage unavailable"))
    await onClicked(info, tab)
    expect(generateAlias).not.toHaveBeenCalled()
    expect(chrome.notifications.create).toHaveBeenCalledWith(
      "mailcow-alias-error",
      expect.objectContaining({ message: "Storage unavailable" }),
      expect.any(Function)
    )
    log.mockRestore()
  })

  it("handles failed onboarding writes", async () => {
    mockSet.mockRejectedValueOnce(new Error("Write failed"))
    await onInstalled({ reason: "install" } as chrome.runtime.InstalledDetails)
    expect(chrome.notifications.create).toHaveBeenCalledWith(
      "mailcow-setup-error",
      expect.objectContaining({ message: "Write failed" }),
      expect.any(Function)
    )
    expect(chrome.runtime.openOptionsPage).not.toHaveBeenCalled()
  })

  it("handles menu callback errors", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {})
    jest
      .mocked(chrome.contextMenus.removeAll)
      .mockImplementationOnce((callback) => {
        Object.assign(chrome.runtime, {
          lastError: { message: "Menu unavailable" }
        })
        try {
          callback?.()
        } finally {
          Object.assign(chrome.runtime, { lastError: undefined })
        }
      })
    await onInstalled({ reason: "update" } as chrome.runtime.InstalledDetails)
    expect(log).toHaveBeenCalledWith("Menu unavailable")
    expect(chrome.contextMenus.create).not.toHaveBeenCalled()
    log.mockRestore()
  })

  it("handles notification throws without losing session-expiry login", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {})
    jest.mocked(chrome.notifications.create).mockImplementationOnce(() => {
      throw new Error("Notifications unavailable")
    })
    jest.mocked(generateAlias).mockRejectedValueOnce(new MailcowSessionError())
    await onClicked(info, tab)
    expect(chrome.tabs.create).toHaveBeenCalledWith(
      { url: settings.host },
      expect.any(Function)
    )
    log.mockRestore()
  })

  it("consumes notification and login callback errors", async () => {
    const log = jest.spyOn(console, "error").mockImplementation(() => {})
    jest.mocked(generateAlias).mockRejectedValueOnce(new MailcowSessionError())
    await onClicked(info, tab)
    Object.assign(chrome.runtime, {
      lastError: { message: "Browser action failed" }
    })
    try {
      const notificationCallback = jest
        .mocked(chrome.notifications.create)
        .mock.calls[0].at(-1)
      if (typeof notificationCallback === "function") notificationCallback("")
      jest.mocked(chrome.tabs.create).mock.calls[0][1]?.(tab)
      expect(log).toHaveBeenCalledTimes(2)
      expect(log).toHaveBeenCalledWith("Browser action failed")
    } finally {
      Object.assign(chrome.runtime, { lastError: undefined })
      log.mockRestore()
    }
  })
})

describe("login code context menu", () => {
  it("opens the picker for the originating tab and frame", async () => {
    jest.clearAllMocks()
    jest
      .mocked(chrome.runtime.getURL)
      .mockImplementation((path) => `chrome-extension://test/${path}`)
    const pending = onClicked(
      { ...info, menuItemId: "findLoginCode", frameId: 7 },
      tab
    )
    expect(chrome.tabs.sendMessage).toHaveBeenCalledWith(
      42,
      { message: "prepareInsertion", kind: "code" },
      { frameId: 7 },
      expect.any(Function)
    )
    const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
    if (typeof callback !== "function") throw new Error("Missing callback")
    callback({ token: "field-token" })
    await pending
    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "chrome-extension://test/tabs/code-finder.html?site=shop.example.org&tab=42&frame=7&token=field-token"
      }),
      expect.any(Function)
    )
    expect(generateAlias).not.toHaveBeenCalled()
  })
  it("offers copying when the field cannot be reached", async () => {
    jest.clearAllMocks()
    const pending = onClicked({ ...info, menuItemId: "findLoginCode" }, tab)
    const callback = jest.mocked(chrome.tabs.sendMessage).mock.calls[0].at(-1)
    if (typeof callback !== "function") throw new Error("Missing callback")
    callback(undefined)
    await pending
    expect(chrome.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "chrome-extension://test/tabs/code-finder.html?site=shop.example.org"
      }),
      expect.any(Function)
    )
  })
})
