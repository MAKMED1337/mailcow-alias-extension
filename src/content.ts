import type { PlasmoCSConfig } from "plasmo"

import {
  type CopyAcknowledgement,
  type CopyRequest,
  copyText
} from "~clipboard"
import { type RegistrationNames, fillRegistrationNames } from "~registration"

export const config: PlasmoCSConfig = {
  matches: ["http://*/*", "https://*/*"],
  all_frames: true
}

let fieldTarget:
  | {
      element: HTMLInputElement | HTMLTextAreaElement
      token: string
      url: string
      created: number
    }
  | undefined
document.addEventListener(
  "contextmenu",
  (event) => {
    const element = event.composedPath()[0]
    fieldTarget = undefined
    if (
      (element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement) &&
      !element.disabled &&
      !element.readOnly
    ) {
      fieldTarget = {
        element,
        token: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, "0")
        ).join(""),
        url: location.href,
        created: Date.now()
      }
    }
  },
  true
)

chrome.runtime.onMessage.addListener(
  (request: unknown, _sender, sendResponse) => {
    if (window !== window.top || !request || typeof request !== "object") return
    const message = request as Partial<CopyRequest>
    if (
      message.message !== "copyText" ||
      typeof message.textToCopy !== "string"
    )
      return

    const acknowledge = (copied: boolean) => {
      const response: CopyAcknowledgement = { copied }
      sendResponse(response)
    }
    void copyText(message.textToCopy).then(
      () => acknowledge(true),
      () => acknowledge(false)
    )
    // Keep the callback channel open in Chrome MV3 and Firefox MV2.
    return true
  }
)

chrome.runtime.onMessage.addListener(
  (request: unknown, sender, sendResponse) => {
    if (
      sender.id !== chrome.runtime.id ||
      !request ||
      typeof request !== "object"
    )
      return
    const message = request as {
      message?: string
      token?: string
      value?: string
      names?: RegistrationNames
    }
    if (message.message === "prepareInsertion") {
      sendResponse({ token: fieldTarget?.token })
    } else if (message.message === "insertAlias") {
      const target = fieldTarget
      if (
        !target ||
        message.token !== target.token ||
        target.url !== location.href ||
        Date.now() - target.created > 10 * 60 * 1000 ||
        !target.element.isConnected ||
        target.element.disabled ||
        target.element.readOnly ||
        typeof message.value !== "string" ||
        !message.value.includes("@") ||
        (target.element instanceof HTMLInputElement &&
          !["text", "email", "search"].includes(target.element.type)) ||
        (target.element.maxLength >= 0 &&
          target.element.maxLength < message.value.length)
      ) {
        sendResponse({ inserted: false })
        return
      }
      const prototype =
        target.element instanceof HTMLInputElement
          ? HTMLInputElement.prototype
          : HTMLTextAreaElement.prototype
      const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set
      if (!setter) {
        sendResponse({ inserted: false })
        return
      }
      fieldTarget = undefined
      setter.call(target.element, message.value)
      target.element.dispatchEvent(new Event("input", { bubbles: true }))
      target.element.dispatchEvent(new Event("change", { bubbles: true }))
      if (
        message.names &&
        target.element instanceof HTMLInputElement &&
        target.element.value === message.value
      )
        fillRegistrationNames(target.element, message.names)
      target.element.focus()
      sendResponse({ inserted: target.element.value === message.value })
    }
  }
)
