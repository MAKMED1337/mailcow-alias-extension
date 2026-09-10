import { ActionIcon, CopyButton, Group, Text, Tooltip } from "@mantine/core"
import dayjs from "dayjs"
import relativeTime from "dayjs/plugin/relativeTime"
import { ClipboardCheck, Copy, Trash } from "tabler-icons-react"

import { type MailcowAlias } from "~mailcow"

dayjs.extend(relativeTime)

interface AliasRowProps {
  alias: MailcowAlias
  deleting: boolean
  onDelete: () => void
}

export function AliasRow({ alias, deleting, onDelete }: AliasRowProps) {
  const active = alias.permanent || alias.validity * 1000 > Date.now()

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
        <Text>{dayjs(alias.created).fromNow()}</Text>
      </td>

      <td className="actions">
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
              loading={deleting}
              disabled={deleting}
              onClick={onDelete}>
              <Trash size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>
      </td>
    </tr>
  )
}
