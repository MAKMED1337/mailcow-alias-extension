export interface Settings {
  host: string
  aliasDomain: string
  // Lifetime in hours; omitted for permanent aliases.
  aliasValidityHours?: number
}

export const DEFAULT_SETTINGS: Settings = {
  host: "",
  aliasDomain: ""
}
