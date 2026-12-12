import { afterEach, expect, it, jest } from "@jest/globals"

import { accepts, fillField } from "~aliasField"

const address = "alias@example.org"
afterEach(() => document.body.replaceChildren())

it.each(["input", "textarea"] as const)(
  "fills a controlled %s and notifies the form",
  (tag) => {
    const form = document.createElement("form")
    const field = document.createElement(tag)
    form.append(field)
    document.body.append(form)
    const events: string[] = []
    for (const type of ["input", "change", "submit"])
      form.addEventListener(type, () => events.push(type))
    const tracker = jest.spyOn(field, "value", "set")
    expect(accepts(field, "alias", address)).toBe(true)
    expect(fillField(field, address)).toBe(true)
    expect(tracker).not.toHaveBeenCalled()
    expect(field.value).toBe(address)
    expect(events).toEqual(["input", "change"])
  }
)

it.each([
  { disabled: true },
  { readOnly: true },
  { type: "password" },
  { maxLength: 1 }
])("skips an unsuitable field %p", (props) => {
  const field = Object.assign(document.createElement("input"), props)
  document.body.append(field)
  expect(accepts(field, "alias", address)).toBe(false)
})
