import { beforeEach, describe, expect, it, jest } from "@jest/globals"

require("~content")
const listener = jest.mocked(chrome.runtime.onMessage.addListener).mock
  .calls[1][0]
const sender = { id: chrome.runtime.id } as chrome.runtime.MessageSender
function message(request: unknown, from = sender) {
  const response = jest.fn()
  listener(request, from, response)
  return response.mock.calls[0]?.[0] as
    | { token?: string; inserted?: boolean }
    | undefined
}
function prepare(element: HTMLElement) {
  element.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, composed: true })
  )
  return message({ message: "prepareInsertion" })?.token
}
function field() {
  const input = document.createElement("input")
  document.body.append(input)
  return input
}
beforeEach(() => {
  document.body.replaceChildren()
})

describe("context-menu alias insertion", () => {
  it("fills the original field and dispatches framework input events without submitting", () => {
    const input = field()
    const token = prepare(input)
    const second = field()
    second.focus()
    const onInput = jest.fn()
    const onChange = jest.fn()
    input.addEventListener("input", onInput)
    input.addEventListener("change", onChange)
    expect(
      message({ message: "insertAlias", token, value: "alias@example.org" })
    ).toEqual({ inserted: true })
    expect(input.value).toBe("alias@example.org")
    expect(second.value).toBe("")
    expect(onInput).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(
      message({ message: "insertAlias", token, value: "new@example.org" })
    ).toEqual({ inserted: false })
  })
  it.each([
    "wrong token",
    "removed",
    "readonly",
    "disabled",
    "new context",
    "split field",
    "password",
    "navigated",
    "expired"
  ])("rejects an unavailable target: %s", (reason) => {
    const input = field()
    let token = prepare(input)
    if (reason === "wrong token") token = "wrong"
    if (reason === "password") input.type = "password"
    if (reason === "removed") input.remove()
    if (reason === "readonly") input.readOnly = true
    if (reason === "disabled") input.disabled = true
    if (reason === "new context") prepare(field())
    if (reason === "split field") input.maxLength = 1
    if (reason === "navigated") history.replaceState({}, "", "/another")
    const now =
      reason === "expired"
        ? jest.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60 * 1000)
        : undefined
    try {
      expect(
        message({ message: "insertAlias", token, value: "alias@example.org" })
      ).toEqual({ inserted: false })
      expect(input.value).toBe("")
    } finally {
      now?.mockRestore()
      history.replaceState({}, "", "/")
    }
  })
  it("ignores messages from other extensions", () => {
    const input = field()
    const token = prepare(input)
    expect(
      message(
        { message: "insertAlias", token, value: "alias@example.org" },
        { id: "another-extension" }
      )
    ).toBeUndefined()
    expect(input.value).toBe("")
  })
})
