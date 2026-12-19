import { afterEach, expect, it, jest } from "@jest/globals"

import "~content"

const listener = jest.mocked(chrome.runtime.onMessage.addListener).mock
  .calls[1][0]
function message(request: unknown, id = chrome.runtime.id) {
  const respond = jest.fn()
  listener(request, { id }, respond)
  return respond.mock.calls[0]?.[0] as
    | { token?: string; inserted?: boolean }
    | undefined
}

function selectField(type = "text", kind?: string) {
  const field = Object.assign(document.createElement("input"), { type })
  document.body.append(field)
  field.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }))
  const token = message({ message: "prepareInsertion", kind })?.token
  const request = { message: "insertAlias", token, value: "alias@example.org" }
  return { field, request }
}

afterEach(() => {
  document.body.replaceChildren()
  history.replaceState({}, "", "/")
  jest.restoreAllMocks()
})

it("fills the clicked field once even if focus moves", () => {
  const { field, request } = selectField()
  const other = document.createElement("input")
  document.body.append(other)
  other.focus()
  expect(message(request)).toEqual({ inserted: true })
  expect(field.value).toBe(request.value)
  expect(other.value).toBe("")
  expect(message(request)).toEqual({ inserted: false })
})

it("ignores other extensions and malformed aliases", () => {
  const { field, request } = selectField()
  expect(message(request, "another-extension")).toBeUndefined()
  expect(message({ ...request, value: 42 })).toEqual({ inserted: false })
  expect(message({ ...request, value: "invalid" })).toEqual({ inserted: false })
  expect(field.value).toBe("")
})

it("does not prepare a field that cannot hold an alias", () => {
  const field = Object.assign(document.createElement("input"), {
    type: "password"
  })
  document.body.append(field)
  field.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }))
  expect(message({ message: "prepareInsertion" })).toEqual({ token: undefined })
})

it("keeps a pending target when another field is clicked", () => {
  const first = selectField()
  const second = selectField()
  expect(message(second.request)).toEqual({ inserted: true })
  expect(message(first.request)).toEqual({ inserted: true })
  expect(first.field.value).toBe(first.request.value)
  expect(second.field.value).toBe(second.request.value)
})

it.each<[string, (field: HTMLInputElement) => void]>([
  [
    "a field becoming read-only",
    (field) => {
      field.readOnly = true
    }
  ],
  [
    "a field becoming disabled",
    (field) => {
      field.disabled = true
    }
  ],
  [
    "a field being split",
    (field) => {
      field.maxLength = 1
    }
  ],
  ["removal", (field: HTMLInputElement) => field.remove()],
  ["navigation", () => history.replaceState({}, "", "/another")],
  [
    "expiry",
    () => jest.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60 * 1000)
  ]
])("rejects an old target after %s", (_reason, invalidate) => {
  const { field, request } = selectField()
  invalidate(field)
  expect(
    message({
      message: "insertLoginCode",
      token: request.token,
      code: "012345"
    })
  ).toEqual({ inserted: false })
  expect(message(request)).toEqual({ inserted: false })
  expect(field.value).toBe("")
})

it.each(["text", "tel", "number", "password"])(
  "fills a code once in a %s field",
  (type) => {
    const {
      field,
      request: { token }
    } = selectField(type, "code")
    const request = { message: "insertLoginCode", token, code: "012345" }
    expect(message(request)).toEqual({ inserted: true })
    expect(field.value).toBe("012345")
    expect(message(request)).toEqual({ inserted: false })
  }
)

it.each(["bad", "abcdef", "12345678901", "", null])(
  "rejects malformed code %p",
  (code) => {
    const {
      field,
      request: { token }
    } = selectField()
    expect(message({ message: "insertLoginCode", token, code })).toEqual({
      inserted: false
    })
    expect(field.value).toBe("")
  }
)

it("rejects a code from a different target or sender", () => {
  const {
    field,
    request: { token }
  } = selectField()
  const request = { message: "insertLoginCode", token, code: "123456" }
  expect(message(request, "another-extension")).toBeUndefined()
  expect(message({ ...request, token: "other" })).toEqual({ inserted: false })
  expect(field.value).toBe("")
})
