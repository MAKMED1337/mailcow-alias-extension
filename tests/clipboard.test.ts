import { afterEach, beforeEach, expect, it, jest } from "@jest/globals"
import { copyText } from "~clipboard"
import "~content"

const onMessage = jest.mocked(chrome.runtime.onMessage.addListener).mock
  .calls[0][0]
const writeText = jest.fn<(text: string) => Promise<void>>()
const execCommand = jest.fn<(command: string) => boolean>()

beforeEach(() => {
  document.body.innerHTML = ""
  Object.assign(window, { isSecureContext: true })
  jest.spyOn(window, "prompt").mockReturnValue(null)
  writeText.mockReset().mockResolvedValue(undefined)
  execCommand.mockReset().mockReturnValue(true)
  Object.assign(navigator, { clipboard: { writeText } })
  Object.assign(document, { execCommand })
})

afterEach(() => {
  expect(window.prompt).not.toHaveBeenCalled()
  jest.restoreAllMocks()
  document.body.innerHTML = ""
  document.getSelection()?.removeAllRanges()
})

it("prefers Clipboard API and avoids touching the page", async () => {
  await copyText("alias@example.com")
  expect(writeText).toHaveBeenCalledWith("alias@example.com")
  expect(execCommand).not.toHaveBeenCalled()
  expect(document.querySelector("span")).toBeNull()
})

it("uses the fallback in an insecure HTTP page context", async () => {
  Object.assign(window, { isSecureContext: false })
  await copyText("alias@example.com")
  expect(writeText).not.toHaveBeenCalled()
  expect(execCommand).toHaveBeenCalledWith("copy")
  expect(document.querySelector("span")).toBeNull()
})

it.each(["absent", "rejected"])(
  "uses the checked fallback when Clipboard API is %s",
  async (state) => {
    if (state === "absent") Object.assign(navigator, { clipboard: undefined })
    else writeText.mockRejectedValueOnce(new Error("Permission denied"))
    execCommand.mockImplementationOnce(() => {
      expect(document.getSelection()?.toString()).toBe(
        "alias@example.com"
      )
      return true
    })
    await copyText("alias@example.com")
    expect(execCommand).toHaveBeenCalledWith("copy")
    expect(document.querySelector("span")).toBeNull()
  }
)

it.each(["success", "false", "throw"])(
  "restores input focus and selection after fallback %s",
  async (result) => {
    Object.assign(navigator, { clipboard: undefined })
    const input = document.createElement("input")
    input.value = "original value"
    document.body.appendChild(input)
    input.focus()
    input.setSelectionRange(2, 6, "backward")
    execCommand.mockImplementationOnce(() => {
      if (result === "throw") throw new Error("Copy refused")
      return result === "success"
    })
    const request = copyText("alias@example.com")
    if (result === "success") await request
    else await expect(request).rejects.toThrow()
    expect(document.activeElement).toBe(input)
    expect([
      input.selectionStart,
      input.selectionEnd,
      input.selectionDirection
    ]).toEqual([2, 6, "backward"])
    expect(input.value).toBe("original value")
    expect(document.querySelector("span")).toBeNull()
  }
)

it("restores selected page text after fallback", async () => {
  Object.assign(navigator, { clipboard: undefined })
  document.body.textContent = "original page text"
  const range = document.createRange()
  range.setStart(document.body.firstChild!, 0)
  range.setEnd(document.body.firstChild!, 8)
  document.getSelection()!.addRange(range)
  execCommand.mockReturnValueOnce(false)
  await expect(copyText("alias@example.com")).rejects.toThrow()
  expect(document.getSelection()!.toString()).toBe("original")
  expect(document.querySelector("span")).toBeNull()
})

it.each([true, false])(
  "acknowledges the asynchronous copy result: %p",
  async (copied) => {
    if (!copied) {
      writeText.mockRejectedValueOnce(new Error("Denied"))
      execCommand.mockReturnValueOnce(false)
    }
    const respond = jest.fn()
    const response = new Promise<void>((resolve) => {
      respond.mockImplementation(() => resolve())
    })
    expect(
      onMessage(
        { message: "copyText", textToCopy: "alias@example.com" },
        {},
        respond
      )
    ).toBe(true)
    await response
    expect(respond).toHaveBeenCalledWith({ copied })
    expect(respond).toHaveBeenCalledTimes(1)
  }
)

it.each([
  null,
  {},
  { message: "other" },
  { message: "copyText", textToCopy: 42 }
])("ignores malformed or unrelated messages: %p", (request) => {
  const respond = jest.fn()
  expect(onMessage(request, {}, respond)).toBeUndefined()
  expect(writeText).not.toHaveBeenCalled()
  expect(respond).not.toHaveBeenCalled()
})
