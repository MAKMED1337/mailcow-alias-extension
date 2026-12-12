import { afterEach, beforeEach, expect, it, jest } from "@jest/globals"
import { type Root, createRoot } from "react-dom/client"
import { Simulate, act } from "react-dom/test-utils"

import { CodeFinder } from "~Components/CodeFinder"
import { insertLoginCode } from "~loginCodes"
import { type MailcowAlias, detectMailcowAccount } from "~mailcow"
import { findSogoCodes } from "~sogo"
import { SogoSessionError } from "~sogoClient"

jest.mock("~mailcow", () => ({
  ...jest.requireActual<typeof import("~mailcow")>("~mailcow"),
  detectMailcowAccount: jest.fn()
}))
jest.mock("~sogo", () => ({
  ...jest.requireActual<typeof import("~sogo")>("~sogo"),
  findSogoCodes: jest.fn()
}))
jest.mock("~loginCodes", () => ({
  ...jest.requireActual<typeof import("~loginCodes")>("~loginCodes"),
  insertLoginCode: jest.fn()
}))
let container: HTMLDivElement
let root: Root
const host = "https://mail.example.com"
const alias = {
  address: "alias@example.com",
  description: "shop.test"
} as MailcowAlias
const target = { tabId: 42, frameId: 0, token: "target" }
function button(text: string) {
  const element = Array.from(container.querySelectorAll("button")).find(
    (item) => item.textContent === text
  )
  if (!element) throw new Error(`Missing button ${text}`)
  return element
}
beforeEach(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  })
  container = document.createElement("div")
  document.body.append(container)
  root = createRoot(container)
  jest.mocked(detectMailcowAccount).mockResolvedValue({
    username: "user@example.com",
    primaryDomain: "example.com"
  })
  jest
    .mocked(findSogoCodes)
    .mockReset()
    .mockResolvedValue([
      {
        code: "012345",
        uid: "1",
        subject: "Your code",
        sender: "auth@shop.test",
        date: "10:30"
      }
    ])
  jest.mocked(insertLoginCode).mockReset().mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
it("searches the site alias on demand, displays metadata, and only fills the selected code", async () => {
  await act(async () =>
    root.render(
      <CodeFinder
        host={host}
        aliases={[alias]}
        hostname="shop.test"
        target={target}
      />
    )
  )
  expect(findSogoCodes).not.toHaveBeenCalled()
  await act(async () => Simulate.click(button("Search SOGo")))
  expect(findSogoCodes).toHaveBeenCalledWith(
    host,
    "user@example.com",
    alias.address
  )
  expect(container.textContent).toContain("auth@shop.test · 10:30")
  expect(insertLoginCode).not.toHaveBeenCalled()
  await act(async () => Simulate.click(button("Fill code")))
  expect(insertLoginCode).toHaveBeenCalledWith(target, "012345")
  expect(container.textContent).toContain("Code inserted")
})
it("provides a SOGo sign-in link and allows retrying", async () => {
  jest.mocked(findSogoCodes).mockRejectedValueOnce(new SogoSessionError())
  await act(async () =>
    root.render(
      <CodeFinder host={host} aliases={[alias]} hostname="shop.test" />
    )
  )
  await act(async () => Simulate.click(button("Search SOGo")))
  expect(container.querySelector(`a[href="${host}/SOGo/"]`)?.textContent).toBe(
    "Sign in to SOGo"
  )
  await act(async () => Simulate.click(button("Search SOGo")))
  expect(container.textContent).toContain("012345")
})
it("requires choosing a recipient when multiple aliases match", async () => {
  await act(async () =>
    root.render(
      <CodeFinder
        host={host}
        aliases={[alias, { ...alias, address: "second@example.com" }]}
        hostname="shop.test"
      />
    )
  )
  expect(button("Search SOGo").disabled).toBe(true)
  expect(findSogoCodes).not.toHaveBeenCalled()
})
