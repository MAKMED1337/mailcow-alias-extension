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
import { createRoot, type Root } from "react-dom/client"
import { act } from "react-dom/test-utils"

import { MailcowSessionError, fetchAliases } from "~mailcow"
import IndexOptions from "~options"
import type { Settings } from "~settings"

let mockSettings: Settings
const mockUpdateSettings = jest.fn<(settings: Settings) => Promise<void>>()
jest.mock("@plasmohq/storage/hook", () => ({
  useStorage: ({ key }: { key: string }) =>
    key === "settings" ? [mockSettings, mockUpdateSettings] : [false, jest.fn()]
}))
jest.mock("~storage", () => ({ extensionStorage: {} }))
jest.mock("~theme", () => ({
  ThemeProvider: ({ children }: PropsWithChildren) => children
}))
jest.mock("~mailcow", () => ({
  ...jest.requireActual<typeof import("~mailcow")>("~mailcow"),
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

  it("checks the session and saves normalized host and domain", async () => {
    mockSettings = {
      host: "https://MAIL.example.com/user",
      aliasDomain: " EXAMPLE.COM "
    }
    await render()
    expect(container.querySelectorAll("input")).toHaveLength(2)
    await act(async () => button("Save & Test Mailcow Session").click())

    expect(fetchAliases).toHaveBeenCalledWith("https://mail.example.com")
    expect(mockUpdateSettings).toHaveBeenCalledWith({
      host: "https://mail.example.com",
      aliasDomain: "example.com"
    })
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Connected", color: "green" })
    )
  })

  it("allows login and retry after an expired session without saving failed settings", async () => {
    jest.mocked(fetchAliases).mockRejectedValueOnce(new MailcowSessionError())
    await render()
    await act(async () => button("Save & Test Mailcow Session").click())

    expect(mockUpdateSettings).not.toHaveBeenCalled()
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Your Mailcow session has expired. Sign in again.",
        color: "red"
      })
    )
    expect(button("Save & Test Mailcow Session").disabled).toBe(false)
    await act(async () => button("Open Mailcow Login").click())
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: mockSettings.host })

    await act(async () => button("Save & Test Mailcow Session").click())
    expect(mockUpdateSettings).toHaveBeenCalledWith(mockSettings)
  })

  it.each([
    { host: "", aliasDomain: "example.com" },
    { host: "javascript:alert(1)", aliasDomain: "example.com" },
    { host: "https://mail.example.com", aliasDomain: null }
  ])("requires a host and alias domain before saving: %p", async (settings) => {
    mockSettings = settings
    await render()
    expect(button("Save & Test Mailcow Session").disabled).toBe(true)
    expect(fetchAliases).not.toHaveBeenCalled()
  })
})
