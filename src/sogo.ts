import * as v from "valibot"

import { normalizeHost } from "~settings"
import { sogoJson, xsrfToken } from "~sogoClient"

const listSchema = v.object({
  uids: v.array(v.unknown()),
  threaded: v.optional(v.union([v.boolean(), v.number()]), false)
})

export async function searchInbox(
  host: string,
  username: string,
  recipient: string
) {
  const origin = normalizeHost(host)
  if (!origin) throw new Error("Configure an HTTPS Mailcow host first.")
  const address = recipient.trim().toLowerCase()
  if (!/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(address))
    throw new Error("Enter the email address that received the code.")
  const token = await xsrfToken(origin)
  const inbox = `${origin}/SOGo/so/${encodeURIComponent(
    username
  )}/Mail/0/folderINBOX`
  const since = new Date()
  since.setDate(since.getDate() - 1)
  const date = `${since.getFullYear()}-${String(since.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(since.getDate()).padStart(2, "0")}`
  const data = v.parse(
    listSchema,
    await sogoJson(`${inbox}/view`, token, {
      sortingAttributes: {
        sort: "arrival",
        asc: false,
        match: "AND",
        noHeaders: true,
        dry: true
      },
      filters: [
        { searchBy: "to", searchInput: address, negative: false },
        { searchBy: "date", searchInput: date, operator: ">=", negative: false }
      ]
    })
  )
  // Threaded responses start with ["uid", "level", "first"], followed by triples.
  const rawUids = data.threaded
    ? data.uids.slice(1).map((row) => (Array.isArray(row) ? row[0] : undefined))
    : data.uids
  const uids = rawUids
    .map((uid) => {
      if (!/^[1-9]\d*$/.test(String(uid)) || !Number.isSafeInteger(Number(uid)))
        throw new Error("SOGo returned an invalid message identifier.")
      return Number(uid)
    })
    .sort((a, b) => b - a)
    .slice(0, 20)

  return { inbox, token, address, uids }
}
