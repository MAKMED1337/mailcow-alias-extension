import type { CopyRequest, CopyAcknowledgement } from "~clipboard"
import { MailcowSessionError, generateAlias } from "~mailcow"
import { DEFAULT_SETTINGS, requireSettings, type Settings } from "~settings"
import { extensionStorage } from "~storage"
import { buildWebsiteAliasOptions, getWebsiteHostname } from "~websiteAlias"

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return

  await extensionStorage.set("settings", DEFAULT_SETTINGS)
  await extensionStorage.set("initialSetup", true)
  chrome.runtime.openOptionsPage()
})

chrome.contextMenus.create({
  title: "Generate Alias",
  id: "generateAlias",
  contexts: ["all"]
})

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "generateAlias") return

  let settings = await extensionStorage.get<Settings>("settings")
  if (!settings?.host || !settings.aliasDomain) {
    chrome.runtime.openOptionsPage()
    return
  }
  if (tab?.id === undefined || !tab.url) return

  try {
    settings = requireSettings(settings)
    const hostname = getWebsiteHostname(tab.url)
    if (!hostname) return

    const alias = await generateAlias(
      settings.host,
      buildWebsiteAliasOptions(settings, hostname)
    )

    const copyFailed = () =>
      chrome.notifications.create(
        "mailcow-alias-copy-error",
        {
          type: "basic",
          iconUrl: chrome.runtime.getURL(chrome.runtime.getManifest().icons["128"]),
          title: "Alias created, but copying failed",
          message: `${alias.address} is available in the extension's alias list. Copy it there.`
        },
        () => {
          const error = chrome.runtime.lastError
          if (error) console.error(error.message)
        }
      )
    const request: CopyRequest = { message: "copyText", textToCopy: alias.address }
    // Deliver to the originating tab and distinguish creation from copy failure.
    try {
      chrome.tabs.sendMessage(
        tab.id,
        request,
        (response: CopyAcknowledgement | undefined) => {
          const error = chrome.runtime.lastError
          if (error || response?.copied !== true) copyFailed()
        }
      )
    } catch {
      copyFailed()
    }

  } catch (error) {
    chrome.notifications.create(
      "mailcow-alias-error",
      {
        type: "basic",
        iconUrl: chrome.runtime.getURL(chrome.runtime.getManifest().icons["128"]),
        title: "Could not create alias",
        message:
          error instanceof Error ? error.message : "Mailcow request failed"
      },
      () => {
        const error = chrome.runtime.lastError
        if (error) console.error(error.message)
      }
    )
    if (error instanceof MailcowSessionError)
      chrome.tabs.create({ url: settings.host })
    else console.error(error)
  }
})
