import { describe, expect, it } from "@jest/globals"

import { aliasesForWebsite, extractLoginCodes } from "~loginCodes"
import type { MailcowAlias } from "~mailcow"

describe("login code extraction", () => {
  it.each([
    ["Your verification code is 012345", ["012345"]],
    ["Use AB12CD to sign in", ["AB12CD"]],
    ["OTP: 1234. Repeat code: 1234", ["1234"]],
    ["Code: 12345678", ["12345678"]],
    ["Order 123456 shipped", []],
    ["Security code expires in 10 minutes", []],
    ["Your login code: SECURITY", []],
    ["Code: 123456789012", []]
  ])("extracts candidates from %s", (text, codes) => {
    expect(extractLoginCodes(text)).toEqual(codes)
  })
  it("matches saved website descriptions exactly, including optional notes", () => {
    const aliases = [
      "shop.test",
      "shop.test - personal",
      "https://shop.test",
      "evil-shop.test",
      "shop.test.evil"
    ].map((description) => ({ description }) as MailcowAlias)
    expect(aliasesForWebsite(aliases, "shop.test")).toEqual(aliases.slice(0, 3))
    expect(aliasesForWebsite(aliases)).toEqual([])
  })
})
