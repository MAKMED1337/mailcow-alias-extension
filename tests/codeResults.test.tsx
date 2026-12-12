import { afterEach, beforeEach, expect, it, jest } from "@jest/globals"
import { type Root, createRoot } from "react-dom/client"
import { Simulate, act } from "react-dom/test-utils"

import { CodeResults } from "~Components/CodeResults"
import { copyText } from "~clipboard"
import { insertLoginCode } from "~loginCodes"

jest.mock("~clipboard", () => ({ copyText: jest.fn() }))
jest.mock("~loginCodes", () => ({
  ...jest.requireActual<typeof import("~loginCodes")>("~loginCodes"),
  insertLoginCode: jest.fn()
}))
let container: HTMLDivElement
let root: Root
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
  jest.mocked(copyText).mockReset().mockResolvedValue(undefined)
  jest.mocked(insertLoginCode).mockReset().mockResolvedValue(undefined)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
})
it("keeps copying available after insertion fails", async () => {
  jest
    .mocked(insertLoginCode)
    .mockRejectedValueOnce(new Error("The code field is no longer available."))
  const codes = [
    {
      code: "012345",
      uid: "1",
      subject: "Your code",
      sender: "auth@shop.test",
      date: "10:30"
    }
  ]
  await act(async () =>
    root.render(<CodeResults codes={codes} target={target} />)
  )
  await act(async () => Simulate.click(button("Fill code")))
  expect(container.textContent).toContain("no longer available")
  await act(async () => Simulate.click(button("Copy code")))
  expect(copyText).toHaveBeenCalledWith("012345")
})
