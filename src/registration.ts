import { fillField } from "~aliasField"

export interface RegistrationNames {
  first: string
  last: string
}

function matchesName(field: HTMLInputElement, part: keyof RegistrationNames) {
  const hint = field.autocomplete.split(" ").pop()
  if (hint) return hint === (part === "first" ? "given-name" : "family-name")
  return [field.name, field.id].some(
    (key) => key.toLowerCase().replace(/[-_]/g, "") === part + "name"
  )
}

function visibleTextField(field: Element): field is HTMLInputElement {
  return (
    field instanceof HTMLInputElement &&
    field.type === "text" &&
    !field.matches(":disabled") &&
    !field.readOnly &&
    !field.closest("[hidden],[inert]") &&
    field.getClientRects().length > 0 &&
    getComputedStyle(field).visibility === "visible"
  )
}

export function fillRegistrationNames(
  anchor: HTMLInputElement,
  names: RegistrationNames
) {
  const form = anchor.form
  if (!form || !anchor.isConnected) return
  for (const part of ["first", "last"] as const) {
    const fields = Array.from(form.elements)
      .filter(visibleTextField)
      .filter((field) => field !== anchor && matchesName(field, part))
    if (fields.length !== 1) continue
    const field = fields[0]
    if (
      field.value ||
      (field.maxLength >= 0 && field.maxLength < names[part].length)
    )
      continue
    fillField(field, names[part], { focus: false })
  }
}
