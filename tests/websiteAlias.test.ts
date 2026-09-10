import { expect, it } from "@jest/globals"

import { buildWebsiteAliasOptions, getWebsiteHostname } from "~websiteAlias"

it.each([
  ["http://SHOP.example.org:8080/path?q=1#fragment", "shop.example.org"],
  ["https://shop.example.org/path", "shop.example.org"],
  ["https://bücher.example/", "xn--bcher-kva.example"],
  ["http://localhost:3000/", "localhost"]
])("extracts only the website hostname from %s", (url, hostname) => {
  expect(getWebsiteHostname(url)).toBe(hostname)
})

it.each([
  undefined,
  "",
  "invalid URL",
  "about:blank",
  "chrome://extensions/",
  "file:///tmp/page",
  "ftp://example.com",
  "javascript:alert(1)"
])("rejects unsupported websites: %p", (url) => {
  expect(getWebsiteHostname(url)).toBeUndefined()
})

it.each([
  [undefined, "shop.example.org"],
  ["   ", "shop.example.org"],
  ["  Shopping - receipts  ", "shop.example.org - Shopping - receipts"]
])("builds descriptions with optional note %p", (note, description) => {
  expect(
    buildWebsiteAliasOptions(
      { aliasDomain: "aliases.example.com" },
      "shop.example.org",
      note
    )
  ).toEqual({
    domain: "aliases.example.com",
    description,
    validityHours: undefined
  })
})

it.each([undefined, 1, 24, 168, 744, 8760, 87600, 48])(
  "preserves configured duration %p",
  (aliasValidityHours) => {
    const settings = { aliasDomain: "aliases.example.com", aliasValidityHours }
    const before = { ...settings }
    expect(
      buildWebsiteAliasOptions(settings, "shop.example.org").validityHours
    ).toBe(aliasValidityHours)
    expect(settings).toEqual(before)
  }
)
