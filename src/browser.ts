import { MailcowSessionError } from "~mailcow"

export function reportBrowserError() {
  const error = chrome.runtime.lastError
  if (error) console.error(error.message)
}

export function browserAction(action: () => void) {
  try {
    action()
  } catch (error) {
    console.error(error)
  }
}

export function openLoginIfExpired(error: unknown, host: string | undefined) {
  if (!host || !(error instanceof MailcowSessionError)) return false
  browserAction(() => chrome.tabs.create({ url: host }, reportBrowserError))
  return true
}
