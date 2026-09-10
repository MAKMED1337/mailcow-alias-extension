import type { PlasmoCSConfig } from "plasmo"

import {
  copyText,
  type CopyAcknowledgement,
  type CopyRequest
} from "~clipboard"

export const config: PlasmoCSConfig = {
  matches: ["http://*/*", "https://*/*"]
}

chrome.runtime.onMessage.addListener(
  (request: unknown, _sender, sendResponse) => {
    if (!request || typeof request !== "object") return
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
