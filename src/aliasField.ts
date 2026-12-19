export type Field = HTMLInputElement | HTMLTextAreaElement

export function isEditable(element: EventTarget): element is Field {
  return (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement) &&
    !element.disabled &&
    !element.readOnly
  )
}

const fieldTypes = {
  alias: ["text", "email", "search"],
  code: ["text", "tel", "number", "password"]
}

export type FieldKind = keyof typeof fieldTypes

// Checks that do not need the value, so they can run before it is generated.
export function canHold(field: Field, kind: FieldKind): boolean {
  return (
    isEditable(field) &&
    field.isConnected &&
    (field instanceof HTMLTextAreaElement ||
      fieldTypes[kind].includes(field.type))
  )
}

export function accepts(field: Field, kind: FieldKind, value: string): boolean {
  if (!canHold(field, kind)) return false
  return (
    !field.hasAttribute("maxlength") ||
    field.maxLength < 0 ||
    value.length <= field.maxLength
  )
}

export function fillField(
  field: Field,
  value: string,
  { focus = true } = {}
): boolean {
  // Bypass framework value trackers so they observe the input event.
  const prototype =
    field instanceof HTMLInputElement
      ? HTMLInputElement.prototype
      : HTMLTextAreaElement.prototype
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set
  if (!setter) return false
  setter.call(field, value)
  field.dispatchEvent(new Event("input", { bubbles: true }))
  field.dispatchEvent(new Event("change", { bubbles: true }))
  if (focus) field.focus()
  return field.value === value
}
