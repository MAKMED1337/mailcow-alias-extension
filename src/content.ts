import type { PlasmoCSConfig } from "plasmo"

import {
  type Field,
  acceptsAlias,
  acceptsCode,
  fillField,
  isEditable
} from "~aliasField"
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
  token: string
  url: string
  expires: number
}

let target: FieldTarget | undefined

function captureField(event: MouseEvent) {
  target = undefined
  const field = event.composedPath()[0]
  if (!isEditable(field)) return
  // getRandomValues also works on HTTP pages.
  const token = crypto.getRandomValues(new Uint32Array(4)).join("-")
  target = {
    field,
    token,
    url: location.href,
    expires: Date.now() + 10 * 60 * 1000
  }
}

function insertValue(
  token: unknown,
  value: unknown,
  accepts: (field: Field, value: string) => boolean
) {
  if (!target || target.token !== token) return false
  if (target.url !== location.href || Date.now() > target.expires) return false
  if (typeof value !== "string") return false
  const { field } = target
  if (!accepts(field, value)) return false
  target = undefined
  return fillField(field, value)
}

function insertAlias(
  token: unknown,
  value: unknown,
  names?: RegistrationNames
) {
  const field = target?.field
  const inserted = insertValue(token, value, acceptsAlias)
  if (inserted && field instanceof HTMLInputElement && names) {
    fillRegistrationNames(field, names)
  }
  return inserted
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
    const { message, token, value, code, names } = request as Record<
      string,
      unknown
    > & { names?: RegistrationNames }
    if (message === "prepareInsertion") sendResponse({ token: target?.token })
    if (message === "insertAlias")
      sendResponse({ inserted: insertAlias(token, value, names) })
    if (message === "insertLoginCode")
      sendResponse({ inserted: insertValue(token, code, acceptsCode) })
  }
)
