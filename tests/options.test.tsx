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
  MailcowSessionError,
  detectMailcowAccount,
  fetchAliases
} from "~mailcow"
import IndexOptions from "~options"
import type { Settings } from "~settings"

let mockSettings: Settings
const mockUpdateSettings = jest.fn<(settings: Settings) => Promise<void>>()
jest.mock("~useSettings", () => ({
  useSettings: () => ({
    settings: mockSettings,
    settingsLoading: false,
    updateSettings: mockUpdateSettings
  })
}))
jest.mock("@plasmohq/storage/hook", () => ({
  useStorage: () => [false, jest.fn()]
}))
jest.mock("~storage", () => ({ extensionStorage: {} }))
jest.mock("~theme", () => ({
  ThemeProvider: ({ children }: PropsWithChildren) => children
}))
jest.mock("~mailcow", () => ({
  ...jest.requireActual<typeof import("~mailcow")>("~mailcow"),
  detectMailcowAccount: jest.fn(),
  fetchAliases: jest.fn()
}))

describe("user-session setup", () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
    mockSettings = {
      host: "https://mail.example.com",
      aliasDomain: "example.com"
    }
    mockUpdateSettings.mockReset().mockResolvedValue(undefined)
    jest.mocked(detectMailcowAccount).mockReset().mockResolvedValue({
      username: "user@example.com",
      primaryDomain: "example.com"
    })
    jest.mocked(fetchAliases).mockReset().mockResolvedValue([])
    jest.spyOn(notifications, "show").mockImplementation(() => {})
    jest.mocked(chrome.tabs.create).mockClear()
    container = document.createElement("div")
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    jest.restoreAllMocks()
    Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT")
  })

  async function render() {
    await act(async () => root.render(<IndexOptions />))
  }

  function button(label: string) {
    return Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent === label
    )!
  }

  function input(label: string) {
    return container.querySelector<HTMLInputElement>(
      `input[aria-label="${label}"]`
    )!
  }

  it("checks the session and saves normalized host and domain", async () => {
    mockSettings = {
      host: "https://MAIL.example.com/user",
      aliasDomain: " ALIASES.EXAMPLE.NET "
    }
    await render()
    await act(async () => button("Save & Test Mailcow Session").click())

    expect(detectMailcowAccount).toHaveBeenCalledWith(
      "https://mail.example.com"
    )
    expect(fetchAliases).toHaveBeenCalledWith("https://mail.example.com")
    expect(mockUpdateSettings).toHaveBeenCalledWith({
      host: "https://mail.example.com",
      aliasDomain: "aliases.example.net"
    })
    expect(input("Mailcow Account").value).toBe("user@example.com")
    expect(input("Mailcow Account").readOnly).toBe(true)
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Connected",
        message: "Signed in as user@example.com",
        color: "green"
      })
    )
  })

  it.each(["", "   "])(
    "fills an empty alias domain from the signed-in mailbox: %p",
    async (aliasDomain) => {
      mockSettings = { host: "https://mail.example.com", aliasDomain }
      await render()
      expect(button("Save & Test Mailcow Session").disabled).toBe(false)
      expect(container.textContent).not.toContain("Invalid domain")
      await act(async () => button("Save & Test Mailcow Session").click())

      expect(mockUpdateSettings).toHaveBeenCalledWith({
        host: "https://mail.example.com",
        aliasDomain: "example.com"
      })
      expect(input("Alias Domain").value).toBe("example.com")
      expect(input("Mailcow Account").value).toBe("user@example.com")
    }
  )

  it("keeps settings when the mailbox cannot be detected", async () => {
    jest
      .mocked(detectMailcowAccount)
      .mockRejectedValueOnce(new MailcowSessionError())
    await render()
    await act(async () => button("Save & Test Mailcow Session").click())

    expect(fetchAliases).not.toHaveBeenCalled()
    expect(mockUpdateSettings).not.toHaveBeenCalled()
    expect(input("Mailcow Account").value).toBe("")
    expect(button("Save & Test Mailcow Session").disabled).toBe(false)
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ color: "red" })
    )
  })

  it.each([
    { selected: "24", hours: 24 },
    { selected: "permanent", hours: undefined }
  ])("saves duration $selected", async ({ selected, hours }) => {
    mockSettings.aliasValidityHours = 168
    await render()
    const select = container.querySelector("select")!
    expect(select.value).toBe("168")
    expect(container.textContent).toContain("All changes saved")

    await act(async () => {
      select.value = selected
      Simulate.change(select)
    })
    expect(container.textContent).toContain("Unsaved changes")
    await act(async () => button("Save & Test Mailcow Session").click())

    expect(mockUpdateSettings).toHaveBeenCalledWith({
      ...mockSettings,
      aliasValidityHours: hours
    })
    if (hours === undefined)
      expect(mockUpdateSettings.mock.calls[0][0]).not.toHaveProperty(
        "aliasValidityHours"
      )
  })

  it("clears the detected account when the host changes", async () => {
    await render()
    await act(async () => button("Save & Test Mailcow Session").click())
    expect(input("Mailcow Account").value).toBe("user@example.com")

    await act(async () => {
      input("Host").value = "https://other.example.com"
      Simulate.change(input("Host"))
    })
    expect(input("Mailcow Account").value).toBe("")
  })

  it("allows login and retry after an expired session without saving failed settings", async () => {
    jest.mocked(fetchAliases).mockRejectedValueOnce(new MailcowSessionError())
    await render()
    await act(async () => button("Save & Test Mailcow Session").click())

    expect(mockUpdateSettings).not.toHaveBeenCalled()
    expect(input("Mailcow Account").value).toBe("")
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Your Mailcow session has expired. Sign in again.",
        color: "red"
      })
    )
    expect(button("Save & Test Mailcow Session").disabled).toBe(false)
    expect(chrome.tabs.create).toHaveBeenCalledWith(
      { url: mockSettings.host },
      expect.any(Function)
    )
    await act(async () => button("Open Mailcow Login").click())
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: mockSettings.host })

    await act(async () => button("Save & Test Mailcow Session").click())
    expect(mockUpdateSettings).toHaveBeenCalledWith(mockSettings)
  })

  it.each([
    { host: "", aliasDomain: "example.com" },
    { host: "http://mail.example.com", aliasDomain: "example.com" },
    { host: "javascript:alert(1)", aliasDomain: "example.com" },
    { host: "https://mail.example.com", aliasDomain: "invalid domain" }
  ])("rejects invalid host or alias-domain input: %p", async (settings) => {
    mockSettings = settings
    await render()
    expect(button("Save & Test Mailcow Session").disabled).toBe(true)
    expect(detectMailcowAccount).not.toHaveBeenCalled()
    expect(fetchAliases).not.toHaveBeenCalled()
  })

  it("retains the edited draft when storage rejects a save", async () => {
    mockUpdateSettings.mockRejectedValueOnce(new Error("Storage write failed"))
    await render()
    await act(async () => {
      input("Alias Domain").value = "other.example.com"
      Simulate.change(input("Alias Domain"))
    })
    await act(async () => button("Save & Test Mailcow Session").click())
    expect(input("Alias Domain").value).toBe("other.example.com")
    expect(input("Mailcow Account").value).toBe("")
    expect(container.textContent).toContain("Unsaved changes")
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Storage write failed", color: "red" })
    )
  })

  it("rejects an invalid detected mailbox domain before saving", async () => {
    mockSettings.aliasDomain = ""
    jest
      .mocked(detectMailcowAccount)
      .mockResolvedValueOnce({ username: "user@bad", primaryDomain: "bad" })
    await render()
    await act(async () => button("Save & Test Mailcow Session").click())
    expect(mockUpdateSettings).not.toHaveBeenCalled()
    expect(fetchAliases).not.toHaveBeenCalled()
  })

  it("preserves a valid custom duration and all standard choices", async () => {
    mockSettings.aliasValidityHours = 48
    await render()
    expect(container.querySelector("select")!.value).toBe("48")
    expect(
      Array.from(container.querySelectorAll("option"), (option) => option.value)
    ).toEqual(["permanent", "1", "24", "168", "744", "8760", "87600", "48"])
    await act(async () => button("Save & Test Mailcow Session").click())
    expect(mockUpdateSettings).toHaveBeenCalledWith(mockSettings)
  })

  it("blocks invalid saved durations until the user corrects them", async () => {
    mockSettings.aliasValidityHours = -1
    await render()
    expect(button("Save & Test Mailcow Session").disabled).toBe(true)
    expect(container.textContent).toContain("positive, finite")
  })
})
