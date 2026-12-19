import type { FieldKind } from "~aliasField"
import { browserAction, openLoginIfExpired, reportBrowserError } from "~browser"
import type { CopyAcknowledgement, CopyRequest } from "~clipboard"
import { fetchMailboxNames, generateAlias } from "~mailcow"
import { type Settings, requireSettings } from "~settings"
import { extensionStorage } from "~storage"
import { buildWebsiteAliasOptions, getWebsiteHostname } from "~websiteAlias"

function notify(id: string, title: string, message: string) {
  browserAction(() =>
    chrome.notifications.create(
      id,
      {
        type: "basic",
        iconUrl: chrome.runtime.getURL(
          chrome.runtime.getManifest().icons?.["128"] ?? "icon128.png"
        ),
        title,
        message
      },
      reportBrowserError
    )
  )
}

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install" && details.reason !== "update") return
  browserAction(() =>
    chrome.contextMenus.removeAll(() => {
      if (chrome.runtime.lastError) {
        reportBrowserError()
        return
      }
      browserAction(() =>
        chrome.contextMenus.create(
          {
            title: "Generate Alias",
            id: "generateAlias",
            contexts: ["all"],
            documentUrlPatterns: ["http://*/*", "https://*/*"]
          },
          reportBrowserError
        )
      )
      browserAction(() =>
        chrome.contextMenus.create(
          {
            title: "Generate Alias and Fill Name",
            id: "generateAliasWithName",
            contexts: ["editable"],
            documentUrlPatterns: ["http://*/*", "https://*/*"]
          },
          reportBrowserError
        )
      )
      browserAction(() =>
        chrome.contextMenus.create(
          {
            title: "Find login code",
            id: "findLoginCode",
            contexts: ["editable"],
            documentUrlPatterns: ["http://*/*", "https://*/*"]
          },
          reportBrowserError
        )
      )
    })
  )
  if (details.reason !== "install") return
  try {
    await extensionStorage.set("initialSetup", true)
    browserAction(() => chrome.runtime.openOptionsPage(reportBrowserError))
  } catch (error) {
    notify(
      "mailcow-setup-error",
      "Could not open setup",
      error instanceof Error ? error.message : "Settings storage failed"
    )
  }
})

function prepareInsertion(
  tabId: number,
  frameId: number,
  kind: FieldKind
): Promise<string | undefined> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(
        tabId,
        { message: "prepareInsertion", kind },
        { frameId },
        (response?: { token?: string }) => {
          resolve(
            !chrome.runtime.lastError && typeof response?.token === "string"
              ? response.token
              : undefined
          )
        }
      )
    } catch {
      resolve(undefined)
    }
  })
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "findLoginCode" && tab?.id !== undefined) {
    const tabId = tab.id
    const hostname = getWebsiteHostname(tab.url)
    if (!hostname) return
    const frameId = info.frameId ?? 0
    const openFinder = (token?: string) => {
      const params = new URLSearchParams({ site: hostname })
      if (token) {
        params.set("tab", String(tabId))
        params.set("frame", String(frameId))
        params.set("token", token)
      }
      browserAction(() =>
        chrome.windows.create(
          {
            url: `${chrome.runtime.getURL("tabs/code-finder.html")}?${params}`,
            type: "popup",
            width: 620,
            height: 650
          },
          reportBrowserError
        )
      )
    }
    openFinder(await prepareInsertion(tabId, frameId, "code"))
    return
  }
  const withName = info.menuItemId === "generateAliasWithName"
  if (
    (!withName && info.menuItemId !== "generateAlias") ||
    tab?.id === undefined
  )
    return
  const hostname = getWebsiteHostname(tab.url)
  if (!hostname) return
  let settings: Settings | undefined
  try {
    settings = await extensionStorage.get<Settings>("settings")
    if (!settings?.host || !settings.aliasDomain) {
      browserAction(() => chrome.runtime.openOptionsPage(reportBrowserError))
      return
    }
    settings = requireSettings(settings)
    const frameId = info.frameId ?? 0
    const token = info.editable
      ? await prepareInsertion(tab.id, frameId, "alias")
      : undefined
    const alias = await generateAlias(
      settings.host,
      buildWebsiteAliasOptions(settings, hostname)
    )
    if (token) {
      const names = withName
        ? await fetchMailboxNames(settings.host, alias.goto).catch(
            () => undefined
          )
        : undefined
      if (withName && !names)
        notify(
          "mailcow-name-unavailable",
          "Name unavailable",
          "The alias was created. Enter your name manually."
        )
      const tabId = tab.id
      browserAction(() =>
        chrome.tabs.sendMessage(
          tabId,
          {
            message: "insertAlias",
            token,
            value: alias.address,
            ...(names ? { names } : {})
          },
          { frameId },
          reportBrowserError
        )
      )
    }
    const copyFailed = () =>
      notify(
        "mailcow-alias-copy-error",
        "Alias created, but copying failed",
        `${alias.address} is available in the extension's alias list. Copy it there.`
      )
    const request: CopyRequest = {
      message: "copyText",
      textToCopy: alias.address
    }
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
    notify(
      "mailcow-alias-error",
      "Could not create alias",
      error instanceof Error ? error.message : "Mailcow request failed"
    )
    if (!openLoginIfExpired(error, settings?.host)) console.error(error)
  }
})
