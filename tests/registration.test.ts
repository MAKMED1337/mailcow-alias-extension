import { expect, it, jest } from "@jest/globals"

import { fillRegistrationNames } from "~registration"

it("fills visible names in the selected form and preserves existing values", () => {
  document.body.innerHTML =
    "<form><input type=email><input autocomplete=given-name><input name=last_name><input hidden name=firstName></form><form><input name=lastName></form>"
  const fields = Array.from(document.querySelectorAll("input"))
  for (const field of fields)
    Object.assign(field, { getClientRects: () => [{}] })
  fields[0].focus()
  const input = jest.fn()
  fields[1].addEventListener("input", input)
  fillRegistrationNames(fields[0], { first: "Ada", last: "Lovelace" })
  fillRegistrationNames(fields[0], { first: "Other", last: "Person" })
  expect(fields.map((f) => f.value)).toEqual(["", "Ada", "Lovelace", "", ""])
  expect(input).toHaveBeenCalledTimes(1)
  expect(document.activeElement).toBe(fields[0])
})
