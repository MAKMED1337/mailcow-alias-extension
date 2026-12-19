import type { PlasmoCSConfig } from "plasmo"

import {
  type Field,
  type FieldKind,
  accepts,
  canHold,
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
  url: string
  expires: number
}

interface AliasInsertion {
  message: "insertAlias"
  token: string
  value: string
  names?: RegistrationNames
}

interface CodeInsertion {
  message: "insertLoginCode"
  token: string
  code: string
}

// Menu clicks do not say which element opened the menu, so keep the last one.
let clickedField: Field | undefined
// Each menu action keeps its own target, so a later click cannot replace it.
const targets = new Map<string, FieldTarget>()

function captureField(event: MouseEvent): void {
  const field = event.composedPath()[0]
  clickedField = isEditable(field) ? field : undefined
}

function prepareInsertion(kind: FieldKind): string | undefined {
  if (!clickedField || !canHold(clickedField, kind)) return undefined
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

function isAliasInsertion(request: object): request is AliasInsertion {
  const { message, token, value, names } = request as Partial<AliasInsertion>
  return (
    message === "insertAlias" &&
    typeof token === "string" &&
    typeof value === "string" &&
    value.includes("@") &&
    (names === undefined ||
      (typeof names?.first === "string" && typeof names?.last === "string"))
  )
}

function isCodeInsertion(request: object): request is CodeInsertion {
  const { message, token, code } = request as Partial<CodeInsertion>
  return (
    message === "insertLoginCode" &&
    typeof token === "string" &&
    typeof code === "string" &&
    /^[A-Z0-9]{4,10}$/.test(code)
  )
}

function insertValue(token: string, kind: FieldKind, value: string): boolean {
  const target = targets.get(token)
  if (!target) return false
  if (target.url !== location.href || Date.now() > target.expires) return false
  const { field } = target
  if (!accepts(field, kind, value)) return false
  targets.delete(token)
  return fillField(field, value)
}

function insertAlias({ token, value, names }: AliasInsertion): boolean {
  const field = targets.get(token)?.field
  const inserted = insertValue(token, "alias", value)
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
    const { message, kind } = request as { message?: unknown; kind?: unknown }
    if (message === "prepareInsertion")
      sendResponse({
        token: prepareInsertion(kind === "code" ? "code" : "alias")
      })
    if (message === "insertAlias")
      sendResponse({
        inserted: isAliasInsertion(request) && insertAlias(request)
      })
    if (message === "insertLoginCode")
      sendResponse({
        inserted:
          isCodeInsertion(request) &&
          insertValue(request.token, "code", request.code)
      })
  }
)
