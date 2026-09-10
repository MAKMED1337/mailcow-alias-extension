import copy from "copy-to-clipboard"

export interface CopyRequest {
  message: "copyText"
  textToCopy: string
}

export interface CopyAcknowledgement {
  copied: boolean
}

export async function copyText(text: string): Promise<void> {
  if (!(await copy(text, { fallbackToPrompt: false })))
    throw new Error("Clipboard copy failed")
}
