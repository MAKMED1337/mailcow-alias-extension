import {
  ActionIcon,
  ScrollArea,
  Table,
  Tooltip,
  createStyles
} from "@mantine/core"
import { type Dispatch, type SetStateAction, useState } from "react"
import { Settings as SettingsIcon } from "tabler-icons-react"

import type { MailcowAlias } from "~mailcow"

import { AliasRow } from "./AliasRow"

const useStyles = createStyles((theme) => ({
  header: {
    position: "sticky",
    top: 0,
    backgroundColor: theme.colors.dark[7],
    transition: "box-shadow 150ms ease",
    zIndex: 1,
    "&::after": {
      content: '""',
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      borderBottom: `1px solid ${theme.colors.dark[3]}`
    }
  },

  scrolled: {
    boxShadow: theme.shadows.sm
  }
}))

interface AliasTableProps {
  host: string
  aliases: MailcowAlias[]
  setAliases: Dispatch<SetStateAction<MailcowAlias[]>>
}
//TODO possibily cache stuff
export function AliasTable({ host, aliases, setAliases }: AliasTableProps) {
  const [scrolled, setScrolled] = useState(false)

  const { classes, cx } = useStyles()
  //TODO fix loading
  return (
    <ScrollArea
      sx={{ height: 300 }}
      onScrollPositionChange={({ y }) => setScrolled(y !== 0)}
      offsetScrollbars>
      <Table
        sx={{ maxHeight: 400, maxWidth: 800, isolation: "isolate" }}
        verticalSpacing="xs">
        <thead className={cx(classes.header, { [classes.scrolled]: scrolled })}>
          <tr>
            <th>Alias</th>
            <th>Description</th>
            <th>Target</th>
            <th>Created</th>
            <th style={{ float: "right" }}>
              <Tooltip label="Settings" position="left">
                <ActionIcon
                  aria-label="Settings"
                  component="a"
                  href="/options.html"
                  target="_blank">
                  <SettingsIcon size={18} />
                </ActionIcon>
              </Tooltip>
            </th>
          </tr>
        </thead>
        <tbody>
          {!aliases.length && (
            <tr>
              <td colSpan={5}>No aliases found for this mailbox.</td>
            </tr>
          )}
          {/* TODO show current website aliases on top */}
          {[...aliases]
            .sort((a, b) => b.created.getTime() - a.created.getTime()) .map((alias) => (
              <AliasRow
                host={host}
                alias={alias}
                setAliases={setAliases}
                key={alias.address}
              />
            ))}
        </tbody>
      </Table>
    </ScrollArea>
  )
}
