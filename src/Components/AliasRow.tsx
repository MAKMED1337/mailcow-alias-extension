import {
  ActionIcon,
  CopyButton,
  Group,
  Skeleton,
  Text,
  Tooltip
} from "@mantine/core"
import { notifications } from "@mantine/notifications"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import { type Dispatch, type SetStateAction, useState } from "react"
import { ClipboardCheck, Copy, Trash } from "tabler-icons-react"

import { type MailcowAlias, deleteAlias } from "~mailcow"

dayjs.extend(relativeTime)

interface AliasRowProps {
  host: string
  alias: MailcowAlias
  setAliases: Dispatch<SetStateAction<MailcowAlias[]>>
}

export function AliasRow({ host, alias, setAliases }: AliasRowProps) {
  const [loading, setLoading] = useState(false)
  const active =
    Number(alias.permanent) !== 0 || Number(alias.validity) * 1000 > Date.now()

  // TODO smooth animations for deletions and generating aliases
  // TODO possibly an undo button after delete that stays until you close the popup

  return (
    <tr>
      <td>
        <Text
          size="md"
          weight={500}
          strikethrough={!active}
          c={active ? "" : "dimmed"}>
          {alias.address}
        </Text>
      </td>

      <td>
        <Text>{alias.description || "—"}</Text>
      </td>

      <td>
        <Text strikethrough={!active} c={active ? "" : "dimmed"}>
          {alias.goto}
        </Text>
      </td>

      <td>
        {/* <Text>{alias.modified.toLocaleString()}</Text> */}
        <Text>{dayjs(alias.created).fromNow()}</Text>
      </td>

      {/* TODO: figure out why tooltips are under table header */}
      <td className="actions">
        <Skeleton visible={false}>
          <Group spacing={4} position="right">
            <CopyButton value={alias.address}>
              {({ copied, copy }) => (
                <Tooltip sx={{ zIndex: 2 }} label={copied ? "Copied" : "Copy"}>
                  <ActionIcon
                    aria-label="Copy"
                    onClick={copy}
                    color={copied ? "lime" : "teal"}
                    variant="light">
                    {copied ? <ClipboardCheck size={16} /> : <Copy size={16} />}
                  </ActionIcon>
                </Tooltip>
              )}
            </CopyButton>

            <Tooltip label="Delete">
              <ActionIcon
                aria-label="Delete"
                color="red"
                variant="light"
                loading={loading}
                onClick={async () => {
                  setLoading(true)

                  try {
                    if (!(await deleteAlias(host, alias.address)))
                      throw new Error("Failed to delete alias")

                    setAliases((aliases) =>
                      aliases.filter((a) => a.address !== alias.address)
                    )
                  } catch (error) {
                    notifications.show({
                      title: "Error deleting alias",
                      message:
                        error instanceof Error
                          ? error.message
                          : "Failed to delete alias",
                      color: "red"
                    })
                  } finally {
                    setLoading(false)
                  }
                }}>
                <Trash size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Skeleton>
      </td>
    </tr>
  )
}
