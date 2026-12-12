import { afterEach, beforeEach, expect, it, jest } from "@jest/globals"
import { type Root, createRoot } from "react-dom/client"
import { act } from "react-dom/test-utils"

import { DEFAULT_SETTINGS } from "~settings"
import { useSettings } from "~useSettings"

// This legacy Chrome adapter is unused by the promise-based storage API under test.
jest.mock("pify", () => () => {
  throw new Error("Unexpected legacy storage adapter")
})

const saved = {
  host: "https://mail.example.com",
  aliasDomain: "example.com",
  aliasValidityHours: 24
}
let current: ReturnType<typeof useSettings>
let root: Root
let container: HTMLDivElement
let listener: (
  changes: Record<string, chrome.storage.StorageChange>,
  area: "sync" | "local" | "managed" | "session"
) => void
const read = jest.fn<() => Promise<Record<string, string>>>()
const write = jest.fn<() => Promise<void>>()

function Probe() {
  current = useSettings()
  return null
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  read.mockReset().mockResolvedValue({ settings: JSON.stringify(saved) })
  write.mockReset().mockResolvedValue(undefined)
  chrome.storage.local.get = read as typeof chrome.storage.local.get
  chrome.storage.local.set = write as typeof chrome.storage.local.set
  jest
    .mocked(chrome.storage.onChanged.addListener)
    .mockImplementation((callback) => {
      listener = callback
    })
  jest.mocked(chrome.storage.onChanged.removeListener).mockClear()
  container = document.createElement("div")
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => root.unmount())
  Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT")
})

async function render() {
  await act(async () => root.render(<Probe />))
}

async function change(value?: typeof saved) {
  await act(async () =>
    listener({ settings: { newValue: JSON.stringify(value) } }, "local")
  )
}

it("hydrates existing serialized local settings without rewriting them", async () => {
  await render()
  expect(current.settings).toEqual(saved)
  expect(current.settingsLoading).toBe(false)
  expect(write).not.toHaveBeenCalled()
  expect(read).toHaveBeenCalledWith("settings")
})

it("finishes loading missing settings using defaults without persisting them", async () => {
  read.mockResolvedValue({})
  await render()
  expect(current.settings).toEqual(DEFAULT_SETTINGS)
  expect(current.settingsLoading).toBe(false)
  expect(write).not.toHaveBeenCalled()
})

it("reports read failures and recovers through retry", async () => {
  read.mockRejectedValueOnce(new Error("Storage unavailable"))
  await render()
  expect(current.settingsError?.message).toContain("Retry")
  expect(current.settingsLoading).toBe(false)
  await act(async () => current.reloadSettings())
  expect(current.settings).toEqual(saved)
  expect(current.settingsError).toBeUndefined()
})

it("recovers from read failure on an external update and handles removal", async () => {
  read.mockRejectedValueOnce(new Error("Storage unavailable"))
  await render()
  await change(saved)
  expect(current.settingsError).toBeUndefined()
  expect(current.settings).toEqual(saved)
  await change()
  expect(current.settings).toEqual(DEFAULT_SETTINGS)
})

it("does not let a delayed initial read overwrite an external change", async () => {
  let finish: (value: Record<string, string>) => void
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  await render()
  expect(current.settingsLoading).toBe(true)
  const updated = { ...saved, host: "https://other.example.com" }
  await change(updated)
  await act(async () => finish({ settings: JSON.stringify(saved) }))
  expect(current.settings).toEqual(updated)
})

it("unsubscribes and ignores reads completed after unmount", async () => {
  let finish: (value: Record<string, string>) => void
  read.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      })
  )
  await render()
  const snapshot = current
  await act(async () => root.unmount())
  await act(async () => finish({ settings: JSON.stringify(saved) }))
  expect(current).toBe(snapshot)
  expect(chrome.storage.onChanged.removeListener).toHaveBeenCalledWith(listener)
})

it("preserves settings on failed writes and propagates the error", async () => {
  await render()
  write.mockRejectedValueOnce(new Error("Write failed"))
  await expect(
    current.updateSettings({ ...saved, aliasDomain: "other.example.com" })
  ).rejects.toThrow("Write failed")
  expect(current.settings).toEqual(saved)
})

it("keeps the settings key and JSON serialization when saving", async () => {
  await render()
  await current.updateSettings(saved)
  expect(write).toHaveBeenCalledWith({ settings: JSON.stringify(saved) })
  await change(saved)
  expect(current.settings).toEqual(saved)
})

it("rejects invalid saves without writing and preserves invalid stored configuration", async () => {
  const invalid = { ...saved, host: "http://mail.example.com" }
  read.mockResolvedValue({ settings: JSON.stringify(invalid) })
  await render()
  expect(current.settings).toEqual(invalid)
  await expect(current.updateSettings(invalid)).rejects.toThrow("HTTPS")
  expect(write).not.toHaveBeenCalled()
})
