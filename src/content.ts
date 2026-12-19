import type { PlasmoCSConfig } from "plasmo"

import { type Field, acceptsAlias, fillField, isEditable } from "~aliasField"
import {
  type CopyAcknowledgement,
  type CopyRequest,
  copyText
} from "~clipboard"

export const config: PlasmoCSConfig = {
  matches: ["http://*/*", "https://*/*"],
  all_frames: true
}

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

interface FieldTarget {
  field: Field
  url: string
  expires: number
}

// Menu clicks do not say which element opened the menu, so keep the last one.
let clickedField: Field | undefined
// Each menu action keeps its own target, so a later click cannot replace it.
const targets = new Map<string, FieldTarget>()

function captureField(event: MouseEvent) {
  const field = event.composedPath()[0]
  clickedField = isEditable(field) ? field : undefined
}

function prepareInsertion() {
  if (!clickedField) return undefined
  const now = Date.now()
  for (const [token, { expires }] of targets)
    if (now > expires) targets.delete(token)
  // getRandomValues also works on HTTP pages.
  const token = crypto.getRandomValues(new Uint32Array(4)).join("-")
  targets.set(token, {
    field: clickedField,
    url: location.href,
    expires: now + 10 * 60 * 1000
  })
  return token
}

function insertAlias(token: unknown, value: unknown) {
  if (typeof token !== "string") return false
  const target = targets.get(token)
  if (!target) return false
  if (target.url !== location.href || Date.now() > target.expires) return false
  if (typeof value !== "string" || !value.includes("@")) return false
  const { field } = target
  if (!acceptsAlias(field, value)) return false
  targets.delete(token)
  return fillField(field, value)
}

document.addEventListener("contextmenu", captureField, true)

chrome.runtime.onMessage.addListener(
  (request: unknown, sender, sendResponse) => {
    if (
      sender.id !== chrome.runtime.id ||
      !request ||
      typeof request !== "object"
    )
      return
    const { message, token, value } = request as Record<string, unknown>
    if (message === "prepareInsertion")
      sendResponse({ token: prepareInsertion() })
    if (message === "insertAlias")
      sendResponse({ inserted: insertAlias(token, value) })
  }
)
