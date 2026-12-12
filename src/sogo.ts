import * as v from "valibot"

import { type LoginCode, extractLoginCodes } from "~loginCodes"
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

const addressSchema = v.object({ email: v.string() })
const addressesSchema = v.array(addressSchema)
const headersSchema = v.array(v.array(v.unknown()))
const bodySchema = v.object({
  subject: v.optional(v.string(), ""),
  content: v.optional(v.string(), "")
})

// UIxMailListActions returns a column-name row followed by positional header rows.
// UIxMailActions/viewplain decodes MIME and converts HTML to text on the server.
export async function findSogoCodes(
  host: string,
  username: string,
  recipient: string
): Promise<LoginCode[]> {
  const { inbox, token, address, uids } = await searchInbox(
    host,
    username,
    recipient
  )
  if (uids.length === 0) return []
  const headers = v.parse(
    headersSchema,
    await sogoJson(`${inbox}/headers`, token, { uids })
  )
  if (headers.length === 0) return []
  const codes: LoginCode[] = []
  for (const { uid, sender, date } of matchingMessages(
    headers,
    uids,
    address
  )) {
    const body = v.parse(
      bodySchema,
      await sogoJson(inbox + "/" + uid + "/viewplain", token)
    )
    for (const code of extractLoginCodes(body.subject + "\n" + body.content)) {
      codes.push({ uid, sender, date, code, subject: body.subject })
    }
  }
  return codes
}

function matchingMessages(
  headers: unknown[][],
  uids: number[],
  address: string
) {
  const [columns, ...rows] = headers
  if (
    !["uid", "To", "From", "RelativeDate"].every((column) =>
      columns.includes(column)
    )
  )
    throw new Error("SOGo returned unsupported message headers.")
  const results = []
  for (const row of rows
    .sort(
      (a, b) =>
        Number(b[columns.indexOf("uid")]) - Number(a[columns.indexOf("uid")])
    )
    .slice(0, 20)) {
    const field = (name: string) => row[columns.indexOf(name)]
    const recipients = v.safeParse(addressesSchema, field("To"))
    // IMAP's TO search is a substring match. Verify the full address locally.
    if (
      !recipients.success ||
      !recipients.output.some((item) => item.email.toLowerCase() === address)
    )
      continue
    const uid = String(field("uid"))
    if (!/^\d+$/.test(uid))
      throw new Error("SOGo returned an invalid message identifier.")
    if (!uids.includes(Number(uid))) continue
    const senders = v.safeParse(addressesSchema, field("From"))
    const date = field("RelativeDate")
    results.push({
      uid,
      sender: senders.success
        ? senders.output.map((item) => item.email).join(", ")
        : "Unknown sender",
      date: typeof date === "string" ? date : ""
    })
  }
  return results
}
