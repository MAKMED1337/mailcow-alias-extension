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

function selectField() {
  const field = document.createElement("input")
  document.body.append(field)
  field.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }))
  const token = message({ message: "prepareInsertion" })?.token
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
  ["removal", (field: HTMLInputElement) => field.remove()],
  ["navigation", () => history.replaceState({}, "", "/another")],
  [
    "expiry",
    () => jest.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60 * 1000)
  ]
])("rejects an old target after %s", (_reason, invalidate) => {
  const { field, request } = selectField()
  invalidate(field)
  expect(message(request)).toEqual({ inserted: false })
  expect(field.value).toBe("")
})
