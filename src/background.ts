import { Storage } from "@plasmohq/storage"
import { MailcowSessionError, generateAlias } from "~mailcow"
import type { Settings } from "~settings"

const storage = new Storage()

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return

  await storage.set("settings", {
    host: "",
    aliasDomain: null
  } satisfies Settings)
  await storage.set("initialSetup", true)
  chrome.runtime.openOptionsPage()
})

chrome.contextMenus.create({
  title: "Generate Alias",
  id: "generateAlias",
  contexts: ["all"]
})

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "generateAlias") return

  const settings = await storage.get<Settings>("settings")
  if (!settings?.host || !settings.aliasDomain) {
    chrome.runtime.openOptionsPage()
    return
  }
  if (tab?.id === undefined || !tab.url) return

  try {
    const site = new URL(tab.url)
    if (site.protocol !== "https:" && site.protocol !== "http:") return

    const alias = await generateAlias(settings.host, {
      domain: settings.aliasDomain,
      description: site.hostname,
      permanent: true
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
    if (error instanceof MailcowSessionError)
      chrome.tabs.create({ url: settings.host })
    else console.error(error)
  }
})
