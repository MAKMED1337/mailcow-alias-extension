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
  return (
    address.includes("@") &&
    acceptsValue(field, address, ["text", "email", "search"])
  )
}

export function acceptsCode(field: Field, code: string) {
  return (
    /^[A-Z0-9]{4,10}$/.test(code) &&
    acceptsValue(field, code, ["text", "tel", "number", "password"])
  )
}

function acceptsValue(field: Field, value: string, types: string[]) {
  if (!isEditable(field) || !field.isConnected) return false
  if (
    field.hasAttribute("maxlength") &&
    field.maxLength >= 0 &&
    value.length > field.maxLength
  )
    return false
  return field instanceof HTMLTextAreaElement || types.includes(field.type)
}

export function fillField(field: Field, value: string, { focus = true } = {}) {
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
