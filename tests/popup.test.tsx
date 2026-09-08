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

import {
  type MailcowAlias,
  MailcowSessionError,
  deleteAlias,
  fetchAliases
} from "~mailcow"
import IndexPopup from "~popup"

let mockSettings: { host?: string }
jest.mock("@plasmohq/storage/hook", () => ({
  useStorage: () => [mockSettings]
}))
jest.mock("~storage", () => ({ extensionStorage: {} }))
jest.mock("~theme", () => ({
  ThemeProvider: ({ children }: PropsWithChildren) => children
}))
jest.mock("~mailcow", () => ({
  ...jest.requireActual<typeof import("~mailcow")>("~mailcow"),
  fetchAliases: jest.fn(),
  deleteAlias: jest.fn()
}))

const host = "https://mail.example.com"
const alias: MailcowAlias = {
  address: "random.words@example.com",
  goto: "user@example.com",
  description: "shop.example.org",
  validity: "0",
  permanent: "1",
  created: new Date(2026, 8, 8, 3)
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
    mockSettings = { host }
    jest.mocked(fetchAliases).mockReset().mockResolvedValue([alias])
    jest.mocked(deleteAlias).mockReset().mockResolvedValue(true)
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

  it("lists aliases with only a host configured and deletes by address", async () => {
    await render()

    expect(fetchAliases).toHaveBeenCalledWith(host)
    expect(container.textContent).toContain(alias.address)
    expect(container.textContent).toContain(alias.goto)
    expect(container.querySelector('[aria-label="Disable"]')).toBeNull()

    await clickDelete()

    expect(deleteAlias).toHaveBeenCalledWith(host, alias.address)
    expect(container.textContent).not.toContain(alias.address)
    expect(container.textContent).toContain(
      "No aliases found for this mailbox."
    )
  })

  it("opens setup when there is no host", async () => {
    mockSettings = {}
    await render()

    expect(fetchAliases).not.toHaveBeenCalled()
    expect(container.querySelector('a[href="/options.html"]')).not.toBeNull()
  })

  it("offers the configured Mailcow login when the session expires", async () => {
    jest.mocked(fetchAliases).mockRejectedValueOnce(new MailcowSessionError())
    await render()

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

    mockSettings = { host: "https://other.example.com" }
    jest.mocked(fetchAliases).mockResolvedValueOnce([])
    await render()
    await act(async () => resolveOldRequest([alias]))

    expect(fetchAliases).toHaveBeenLastCalledWith(mockSettings.host)
    expect(container.textContent).not.toContain(alias.address)
    expect(container.textContent).toContain(
      "No aliases found for this mailbox."
    )
  })

  it.each([false, new MailcowSessionError()])(
    "keeps the alias and allows retry after deletion fails: %p",
    async (failure) => {
      jest.mocked(deleteAlias).mockImplementationOnce(async () => {
        if (failure instanceof Error) throw failure
        return false
      })
      await render()
      await clickDelete()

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
})
