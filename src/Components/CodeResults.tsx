import { Alert, Button, Group, Stack, Text } from "@mantine/core"
import { useState } from "react"

import { copyText } from "~clipboard"
import {
  type InsertionTarget,
  type LoginCode,
  insertLoginCode
} from "~loginCodes"

export function CodeResults({
  codes,
  target
}: {
  codes: LoginCode[]
  target?: InsertionTarget
}) {
  const [error, setError] = useState<Error>()
  const [status, setStatus] = useState("")
  async function deliverCode(code: string, fill: boolean) {
    setError(undefined)
    setStatus("")
    try {
      if (fill && target) {
        await insertLoginCode(target, code)
        setStatus("Code inserted. Return to the login page to continue.")
      } else {
        await copyText(code)
        setStatus("Code copied.")
      }
    } catch (error) {
      setError(
        error instanceof Error ? error : new Error("Could not use the code.")
      )
    }
  }

  return (
    <>
      {error && <Alert color="red">{error.message}</Alert>}
      {status && (
        <Text role="status" color="green">
          {status}
        </Text>
      )}
      {codes.map((item) => (
        <Stack
          key={`${item.uid}:${item.code}`}
          spacing={4}
          p="sm"
          sx={(theme) => ({
            border: `1px solid ${theme.colors.gray[5]}`,
            borderRadius: 6
          })}>
          <Text weight={600}>{item.code}</Text>
          <Text size="sm">{item.subject}</Text>
          <Text size="xs" color="dimmed">
            {item.sender} · {item.date}
          </Text>
          <Group>
            {target && (
              <Button size="xs" onClick={() => deliverCode(item.code, true)}>
                Fill code
              </Button>
            )}
            <Button
              size="xs"
              variant="light"
              onClick={() => deliverCode(item.code, false)}>
              Copy code
            </Button>
          </Group>
        </Stack>
      ))}
    </>
  )
}
