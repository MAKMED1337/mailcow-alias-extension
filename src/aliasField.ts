export type Field = HTMLInputElement | HTMLTextAreaElement

export function isEditable(element: EventTarget): element is Field {
  return (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement) &&
    !element.disabled &&
    !element.readOnly
  )
}

// Checks that do not need the address, so they can run before it is generated.
export function canHoldAlias(field: Field): boolean {
  return (
    isEditable(field) &&
    field.isConnected &&
    (field instanceof HTMLTextAreaElement ||
      ["text", "email", "search"].includes(field.type))
  )
}

export function acceptsAlias(field: Field, address: string): boolean {
  if (!canHoldAlias(field)) return false
  return (
    !field.hasAttribute("maxlength") ||
    field.maxLength < 0 ||
    address.length <= field.maxLength
  )
}

export function fillField(field: Field, value: string): boolean {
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
  field.focus()
  return field.value === value
}
