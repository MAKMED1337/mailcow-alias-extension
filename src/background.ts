import {
  MailcowSessionError,
  generateAlias,
  getAliasDurationOptions
} from "~mailcow"
import { DEFAULT_SETTINGS, requireSettings, type Settings } from "~settings"
import { extensionStorage } from "~storage"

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
    const site = new URL(tab.url)
    if (site.protocol !== "https:" && site.protocol !== "http:") return

    const alias = await generateAlias(settings.host, {
      domain: settings.aliasDomain,
      description: site.hostname,
      ...getAliasDurationOptions(settings.aliasValidityHours)
    })

    // Copy in the originating tab, even if the active tab changed while loading.
    chrome.tabs.sendMessage(
      tab.id,
      { message: "copyText", textToCopy: alias.address },
      () => {
        const error = chrome.runtime.lastError
        if (error) console.error(error.message)
      }
    )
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
