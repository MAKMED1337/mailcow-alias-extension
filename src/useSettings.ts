import { useStorage } from "@plasmohq/storage/hook"

import { DEFAULT_SETTINGS, type Settings } from "~settings"
import { extensionStorage } from "~storage"

export function useSettings() {
  const [storedSettings, setStoredSettings] = useStorage<Settings | "loading">(
    { key: "settings", instance: extensionStorage },
    "loading"
  )
  const settingsLoading = storedSettings === "loading"
  const settings = settingsLoading
    ? DEFAULT_SETTINGS
    : storedSettings ?? DEFAULT_SETTINGS

  return {
    settings,
    settingsLoading,
    updateSettings: (settings: Settings) => setStoredSettings(settings)
  }
}
