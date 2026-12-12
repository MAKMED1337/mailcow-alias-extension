import { useCallback, useEffect, useState } from "react"

import { DEFAULT_SETTINGS, type Settings, requireSettings } from "~settings"
import { extensionStorage } from "~storage"

export function useSettings() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [settingsLoading, setSettingsLoading] = useState(true)
  const [settingsError, setSettingsError] = useState<Error>()
  const [revision, setRevision] = useState(0)
  const reloadSettings = useCallback(
    () => setRevision((value) => value + 1),
    []
  )

  useEffect(() => {
    let active = true
    let changed = false
    const accept = (value: Settings | undefined) => {
      if (!active) return
      setSettings(value ?? DEFAULT_SETTINGS)
      setSettingsError(undefined)
      setSettingsLoading(false)
    }
    const callbacks = {
      settings: (change: { newValue?: Settings }) => {
        changed = true
        accept(change.newValue)
      }
    }
    setSettingsLoading(true)
    setSettingsError(undefined)
    async function read() {
      try {
        extensionStorage.watch(callbacks)
        const value = await extensionStorage.get<Settings>("settings")
        if (!changed) accept(value)
      } catch {
        if (active && !changed) {
          setSettingsError(
            new Error(
              "Could not read saved settings. Retry loading them before saving."
            )
          )
          setSettingsLoading(false)
        }
      }
    }
    void read()
    return () => {
      active = false
      extensionStorage.unwatch(callbacks)
    }
  }, [revision])

  const updateSettings = async (value: Settings) => {
    await extensionStorage.set("settings", requireSettings(value))
    // Storage change events update every mounted consumer, including this one.
  }

  return {
    settings,
    settingsLoading,
    settingsError,
    reloadSettings,
    updateSettings
  }
}
