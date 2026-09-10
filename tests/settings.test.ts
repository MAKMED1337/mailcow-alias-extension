import { expect, it } from "@jest/globals"

import { normalizeHost, requireSettings, validateSettings } from "~settings"

const valid = { host: "https://mail.example.com", aliasDomain: "example.com" }

it.each([
  "http://mail.example.com",
  "ftp://mail.example.com",
  "https://user:pass@mail.example.com",
  "bad",
  null
])("rejects unsafe or invalid hosts: %p", (host) => {
  expect(normalizeHost(host)).toBeNull()
  expect(() => requireSettings({ ...valid, host })).toThrow("HTTPS")
})

it("normalizes origin and domain without mutating the input", () => {
  const input = {
    host: " https://MAIL.example.com:8443/user ",
    aliasDomain: " EXAMPLE.COM "
  }
  expect(requireSettings(input)).toEqual({
    host: "https://mail.example.com:8443",
    aliasDomain: "example.com"
  })
  expect(input.aliasDomain).toBe(" EXAMPLE.COM ")
})

it.each([undefined, 1, 24, 168, 744, 8760, 87600, 48, 0.5])(
  "preserves valid duration %p",
  (aliasValidityHours) => {
    expect(
      requireSettings({ ...valid, aliasValidityHours }).aliasValidityHours
    ).toBe(aliasValidityHours)
  }
)

it.each([0, -1, NaN, Infinity, "24", null])(
  "rejects invalid duration %p",
  (aliasValidityHours) => {
    expect(() => requireSettings({ ...valid, aliasValidityHours })).toThrow(
      "duration"
    )
  }
)

it.each([
  "bad",
  "-bad.example.com",
  "bad-.com",
  "example.-com",
  "example.c",
  42
])("rejects invalid domain %p", (aliasDomain) => {
  expect(() => requireSettings({ ...valid, aliasDomain })).toThrow("domain")
})

it("allows a blank domain only during account detection", () => {
  expect(validateSettings({ ...valid, aliasDomain: " " }, true).valid).toBe(
    true
  )
  expect(() => requireSettings({ ...valid, aliasDomain: "" })).toThrow("domain")
  expect(validateSettings(null).valid).toBe(false)
})
