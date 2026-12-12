export type Field = HTMLInputElement | HTMLTextAreaElement

export function isEditable(element: EventTarget): element is Field {
  return (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement) &&
    !element.disabled &&
    !element.readOnly
  )
}

export function acceptsAlias(field: Field, address: string) {
  if (!isEditable(field) || !field.isConnected) return false
  if (
    field.hasAttribute("maxlength") &&
    field.maxLength >= 0 &&
    address.length > field.maxLength
  )
    return false
  return (
    field instanceof HTMLTextAreaElement ||
    ["text", "email", "search"].includes(field.type)
  )
}

export function fillField(field: Field, value: string) {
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
