export interface RegistrationNames {
  first: string
  last: string
}

export function fillRegistrationNames(
  anchor: HTMLInputElement,
  names: RegistrationNames
) {
  const form = anchor.form
  if (!form || !anchor.isConnected) return
  for (const part of ["first", "last"] as const) {
    const token = part === "first" ? "given-name" : "family-name"
    const candidates = Array.from(form.elements).filter(
      (field): field is HTMLInputElement => {
        if (
          !(field instanceof HTMLInputElement) ||
          field === anchor ||
          field.type !== "text" ||
          field.matches(":disabled") ||
          field.readOnly ||
          field.closest("[hidden],[inert]") ||
          field.getClientRects().length === 0 ||
          getComputedStyle(field).visibility !== "visible"
        )
          return false
        const hint = field.autocomplete.split(" ").pop()
        return (
          hint === token ||
          (!hint &&
            [field.name, field.id].some(
              (key) => key.toLowerCase().replace(/[-_]/g, "") === part + "name"
            ))
        )
      }
    )
    if (candidates.length !== 1) continue
    const field = candidates[0]
    if (
      field.value ||
      (field.maxLength >= 0 && field.maxLength < names[part].length)
    )
      continue
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set
    if (!setter) continue
    setter.call(field, names[part])
    field.dispatchEvent(new Event("input", { bubbles: true }))
    field.dispatchEvent(new Event("change", { bubbles: true }))
  }
}
