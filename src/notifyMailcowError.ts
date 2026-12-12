import { notifications } from "@mantine/notifications"

import { openLoginIfExpired } from "~browser"

export function notifyMailcowError(
  error: unknown,
  host: string,
  title: string,
  fallback = "Mailcow request failed"
) {
  notifications.show({
    title,
    message: error instanceof Error ? error.message : fallback,
    color: "red"
  })
  openLoginIfExpired(error, host)
}
